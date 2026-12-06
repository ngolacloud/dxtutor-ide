//! O modo de design da pré-visualização localhost (fase 9 da UI de agentes).
//!
//! A página da pré-visualização é de outra origem (um servidor desta máquina): a app não lhe chega ao documento. Para
//! escolher um elemento dela, um plugin sem comandos injecta o inspector (`preview_inspector.js`) em TODAS as molduras
//! da janela, no início de cada documento (`js_init_script_on_all_frames`; no Linux, um *user script* do WebKitGTK,
//! que corre antes dos scripts da página e fora do CSP dela). O inspector só acorda numa moldura filha directa da
//! janela da app e só fala com ela por `postMessage`; o IPC do Tauri continua a existir só na janela principal (os
//! scripts do Tauri são `for_main_frame_only`), por isso a página não ganha acesso a nada da app.

//!
//! A captura de uma região (fase 9b): o WebKitGTK tira uma fotografia da parte visível do webview — a página da
//! moldura incluída, já composta — e o Rust corta a região que a pessoa desenhou por cima da pré-visualização. A
//! conversão e o PNG fazem-se fora da thread da UI. As funções puras (o corte em píxeis, a conversão do formato do
//! cairo, a redução e o limite de tamanho) estão aqui, com testes; o comando está em `commands/preview.rs`.

use serde::{Deserialize, Serialize};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::Runtime;

/// O maior PNG que segue para o compositor (o limite das imagens do Co-Dev, `MAX_IMAGE_BYTES` da H5c).
pub const MAX_PNG_BYTES: usize = 3_750_000;
/// O lado maior da imagem: uma captura maior é reduzida (um modelo vê pouco mais e paga muito mais).
pub const MAX_SIDE: u32 = 1600;
/// A região mais pequena que se captura, em píxeis CSS.
const MIN_CSS: f64 = 4.0;

/// A região a capturar, em píxeis CSS do webview (o `getBoundingClientRect` da UI), e a largura do webview nas
/// mesmas unidades (com ela sabe-se quantos píxeis da fotografia vale um píxel CSS: o zoom e o HiDPI incluídos).
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Region {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Um rectângulo em píxeis da fotografia.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Crop {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

/// A captura pronta para o compositor.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shot {
    pub width: u32,
    pub height: u32,
    /// o PNG em base64
    pub data: String,
    pub bytes: usize,
}

/// A região em píxeis de uma fotografia `img_w`×`img_h` de um webview com `viewport` píxeis CSS de largura,
/// cortada ao que a fotografia tem. Recusa valores que não são números, uma largura implausível e uma região que
/// fica (quase) vazia.
pub fn crop_of(r: &Region, viewport: f64, img_w: i32, img_h: i32) -> Result<Crop, String> {
    let bad = |what: &str| Err(format!("PREVIEW_SNAPSHOT_REGION: {what}"));
    if ![r.x, r.y, r.width, r.height, viewport]
        .iter()
        .all(|v| v.is_finite())
    {
        return bad("not a number");
    }
    if !(50.0..=20_000.0).contains(&viewport) || img_w <= 0 || img_h <= 0 {
        return bad("viewport");
    }
    if r.width < MIN_CSS || r.height < MIN_CSS {
        return bad("too small");
    }
    let k = f64::from(img_w) / viewport;
    if !(0.1..=10.0).contains(&k) {
        return bad("scale");
    }
    let clamp = |v: f64, max: i32| (v.max(0.0).min(f64::from(max))) as i32;
    let x0 = clamp((r.x * k).floor(), img_w);
    let y0 = clamp((r.y * k).floor(), img_h);
    let x1 = clamp(((r.x + r.width) * k).ceil(), img_w);
    let y1 = clamp(((r.y + r.height) * k).ceil(), img_h);
    if x1 - x0 < 2 || y1 - y0 < 2 {
        return bad("outside the view");
    }
    Ok(Crop {
        x: x0,
        y: y0,
        w: x1 - x0,
        h: y1 - y0,
    })
}

/// Os píxeis do cairo (`ARGB32`: um `u32` na ordem da máquina, alfa pré-multiplicado) em RGBA direito, linha a
/// linha (a `stride` pode ter enchimento no fim de cada linha).
pub fn rgba_of_argb32(data: &[u8], stride: usize, w: usize, h: usize) -> Vec<u8> {
    let mut out = Vec::with_capacity(w * h * 4);
    for row in 0..h {
        let line = &data[row * stride..row * stride + w * 4];
        for px in line.as_chunks::<4>().0 {
            let v = u32::from_ne_bytes(*px);
            let a = v >> 24;
            // um píxel transparente (alfa 0) não tem cor: fica preto transparente
            let un = |c: u32| -> u8 {
                (c * 255 + a / 2)
                    .checked_div(a)
                    .map_or(0, |x| x.min(255) as u8)
            };
            out.extend_from_slice(&[
                un((v >> 16) & 0xff),
                un((v >> 8) & 0xff),
                un(v & 0xff),
                a as u8,
            ]);
        }
    }
    out
}

/// Reduz por um factor inteiro (a média de cada quadrado `f`×`f`), para o lado maior ficar ≤ `max_side`.
pub fn fit(rgba: Vec<u8>, w: u32, h: u32, max_side: u32) -> (Vec<u8>, u32, u32) {
    let side = w.max(h);
    if side <= max_side || max_side == 0 {
        return (rgba, w, h);
    }
    shrink(&rgba, w, h, side.div_ceil(max_side))
}

fn shrink(rgba: &[u8], w: u32, h: u32, f: u32) -> (Vec<u8>, u32, u32) {
    let (nw, nh) = ((w / f).max(1), (h / f).max(1));
    let mut out = vec![0u8; (nw * nh * 4) as usize];
    for y in 0..nh {
        for x in 0..nw {
            let mut acc = [0u32; 4];
            let mut n = 0u32;
            for dy in 0..f {
                for dx in 0..f {
                    let (sx, sy) = (x * f + dx, y * f + dy);
                    if sx >= w || sy >= h {
                        continue;
                    }
                    let i = ((sy * w + sx) * 4) as usize;
                    for c in 0..4 {
                        acc[c] += u32::from(rgba[i + c]);
                    }
                    n += 1;
                }
            }
            let o = ((y * nw + x) * 4) as usize;
            for c in 0..4 {
                out[o + c] = (acc[c] / n.max(1)) as u8;
            }
        }
    }
    (out, nw, nh)
}

fn encode(rgba: &[u8], w: u32, h: u32) -> Result<Vec<u8>, String> {
    let mut buf = Vec::new();
    let mut enc = png::Encoder::new(&mut buf, w, h);
    enc.set_color(png::ColorType::Rgba);
    enc.set_depth(png::BitDepth::Eight);
    let mut wr = enc.write_header().map_err(|e| e.to_string())?;
    wr.write_image_data(rgba).map_err(|e| e.to_string())?;
    wr.finish().map_err(|e| e.to_string())?;
    Ok(buf)
}

/// O PNG da captura: reduzida ao `MAX_SIDE` e, se o ficheiro ainda passar do limite, a metade de cada vez.
pub fn png_shot(rgba: Vec<u8>, w: u32, h: u32) -> Result<Shot, String> {
    use base64::Engine as _;
    let (mut px, mut w, mut h) = fit(rgba, w, h, MAX_SIDE);
    for _ in 0..4 {
        let png = encode(&px, w, h)?;
        if png.len() <= MAX_PNG_BYTES {
            return Ok(Shot {
                width: w,
                height: h,
                bytes: png.len(),
                data: base64::engine::general_purpose::STANDARD.encode(&png),
            });
        }
        (px, w, h) = shrink(&px, w, h, 2);
    }
    Err("PREVIEW_SNAPSHOT_TOO_BIG".into())
}

/// O inspector, como corre (o Tauri embrulha-o numa função: o `return` do início é válido).
pub const INSPECTOR: &str = include_str!("preview_inspector.js");

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("dx-preview-design")
        .js_init_script_on_all_frames(INSPECTOR)
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_inspector_publishes_nothing_and_only_answers_the_app() {
        // sai logo na janela da app e nas molduras que não são filhas directas dela
        assert!(INSPECTOR
            .contains("if (window.top === window || window.parent !== window.top) return;"));
        // só ouve mensagens da janela da app, e com a etiqueta do modo de design
        assert!(INSPECTOR.contains("if (e.source !== app) return;"));
        assert!(INSPECTOR.contains("\"dxtutor-design\""));
        // nada é publicado na página
        for bad in [
            "window.dxtutor",
            "globalThis.",
            "window.__",
            "eval(",
            "new Function",
        ] {
            assert!(!INSPECTOR.contains(bad), "{bad}");
        }
        // os valores dos campos escondidos e de palavra-passe não saem
        assert!(INSPECTOR.contains("removeAttribute(\"value\")"));
    }

    fn region(x: f64, y: f64, width: f64, height: f64) -> Region {
        Region {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn the_region_is_cut_in_the_snapshots_pixels() {
        // 1000 px CSS de largura, fotografia a 2× (HiDPI ou zoom): um píxel CSS vale dois
        let c = crop_of(&region(10.0, 20.0, 100.5, 50.0), 1000.0, 2000, 1200).unwrap();
        assert_eq!(
            c,
            Crop {
                x: 20,
                y: 40,
                w: 201,
                h: 100
            }
        );
        // o que sai da fotografia corta-se
        let c = crop_of(&region(900.0, 550.0, 400.0, 400.0), 1000.0, 1000, 600).unwrap();
        assert_eq!(
            c,
            Crop {
                x: 900,
                y: 550,
                w: 100,
                h: 50
            }
        );
        let c = crop_of(&region(-50.0, -50.0, 100.0, 100.0), 1000.0, 1000, 600).unwrap();
        assert_eq!(
            c,
            Crop {
                x: 0,
                y: 0,
                w: 50,
                h: 50
            }
        );
        // recusas
        for (r, v) in [
            (region(f64::NAN, 0.0, 10.0, 10.0), 1000.0),
            (region(0.0, 0.0, 10.0, 10.0), f64::INFINITY),
            (region(0.0, 0.0, 2.0, 10.0), 1000.0),
            (region(0.0, 0.0, 10.0, 10.0), 10.0),
            (region(2000.0, 0.0, 10.0, 10.0), 1000.0),
        ] {
            assert!(crop_of(&r, v, 1000, 600)
                .unwrap_err()
                .starts_with("PREVIEW_SNAPSHOT_REGION"));
        }
        assert!(crop_of(&region(0.0, 0.0, 10.0, 10.0), 1000.0, 0, 600).is_err());
    }

    #[test]
    fn cairo_pixels_become_straight_rgba() {
        let px =
            |a: u32, r: u32, g: u32, b: u32| ((a << 24) | (r << 16) | (g << 8) | b).to_ne_bytes();
        // 2 píxeis por linha + 4 bytes de enchimento (stride 12), 2 linhas
        let mut data = Vec::new();
        data.extend_from_slice(&px(255, 10, 20, 30));
        data.extend_from_slice(&px(128, 64, 32, 0)); // pré-multiplicado: 128/255 de (128, 64, 0)
        data.extend_from_slice(&[9, 9, 9, 9]);
        data.extend_from_slice(&px(0, 0, 0, 0));
        data.extend_from_slice(&px(255, 255, 255, 255));
        data.extend_from_slice(&[9, 9, 9, 9]);
        let out = rgba_of_argb32(&data, 12, 2, 2);
        assert_eq!(
            out,
            vec![10, 20, 30, 255, 128, 64, 0, 128, 0, 0, 0, 0, 255, 255, 255, 255]
        );
    }

    #[test]
    fn a_big_capture_is_reduced_and_encoded_as_png() {
        // 3200×100: o lado maior passa a 1600 (factor 2), a média de cada quadrado
        let (w, h) = (3200u32, 100u32);
        let mut rgba = Vec::with_capacity((w * h * 4) as usize);
        for i in 0..w * h {
            let v = if i % 2 == 0 { 0 } else { 200 };
            rgba.extend_from_slice(&[v, v, v, 255]);
        }
        let (small, sw, sh) = fit(rgba.clone(), w, h, MAX_SIDE);
        assert_eq!((sw, sh), (1600, 50));
        assert_eq!(&small[..4], &[100, 100, 100, 255]);
        let (same, fw, fh) = fit(vec![1, 2, 3, 4], 1, 1, MAX_SIDE);
        assert_eq!((same, fw, fh), (vec![1, 2, 3, 4], 1, 1));

        let shot = png_shot(rgba, w, h).unwrap();
        assert_eq!((shot.width, shot.height), (1600, 50));
        assert!(shot.bytes <= MAX_PNG_BYTES);
        use base64::Engine as _;
        let png = base64::engine::general_purpose::STANDARD
            .decode(&shot.data)
            .unwrap();
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        let mut dec = png::Decoder::new(std::io::Cursor::new(png))
            .read_info()
            .unwrap();
        let mut buf = vec![0; dec.output_buffer_size().unwrap()];
        let info = dec.next_frame(&mut buf).unwrap();
        assert_eq!((info.width, info.height), (1600, 50));
    }
}
