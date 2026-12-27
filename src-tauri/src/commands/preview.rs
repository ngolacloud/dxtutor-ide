//! A captura de uma região da pré-visualização (fase 9b): o adaptador fino sobre o `crate::preview_design`.
//!
//! Só a janela que pede é fotografada, na parte que está à vista (o que a pessoa vê); nada vai a lado nenhum: o PNG
//! volta à UI, que o põe no compositor do Co-Dev para a pessoa enviar ou tirar. No Linux é o `snapshot` do
//! WebKitGTK, pedido na thread da UI (é lá que o webview vive) e cortado lá; a conversão e o PNG fazem-se num
//! `spawn_blocking`. No macOS é o `takeSnapshot` do WKWebView, nas mesmas condições. Noutros sistemas responde `PREVIEW_SNAPSHOT_UNSUPPORTED`.

use crate::preview_design::{Region, Shot};

#[tauri::command]
pub async fn preview_snapshot(
    webview: tauri::WebviewWindow,
    region: Region,
    viewport: f64,
) -> Result<Shot, String> {
    snapshot(webview, region, viewport).await
}

#[cfg(target_os = "linux")]
async fn snapshot(
    webview: tauri::WebviewWindow,
    region: Region,
    viewport: f64,
) -> Result<Shot, String> {
    use crate::preview_design::{crop_of, png_shot, rgba_of_argb32};
    use std::time::Duration;

    /// os píxeis cortados, ainda no formato do cairo
    struct Raw {
        data: Vec<u8>,
        stride: usize,
        w: usize,
        h: usize,
    }

    fn crop(surface: cairo::Surface, region: &Region, viewport: f64) -> Result<Raw, String> {
        let img = cairo::ImageSurface::try_from(surface)
            .map_err(|_| "PREVIEW_SNAPSHOT_FAILED: not an image".to_string())?;
        // em píxeis da fotografia: o zoom e o HiDPI estão na razão entre a largura dela e a do webview
        img.set_device_scale(1.0, 1.0);
        let c = crop_of(region, viewport, img.width(), img.height())?;
        let mut out = cairo::ImageSurface::create(cairo::Format::ARgb32, c.w, c.h)
            .map_err(|e| e.to_string())?;
        {
            let cr = cairo::Context::new(&out).map_err(|e| e.to_string())?;
            cr.set_source_surface(&img, -f64::from(c.x), -f64::from(c.y))
                .map_err(|e| e.to_string())?;
            cr.paint().map_err(|e| e.to_string())?;
        }
        out.flush();
        let stride = out.stride() as usize;
        let data = out.data().map_err(|e| e.to_string())?.to_vec();
        Ok(Raw {
            data,
            stride,
            w: c.w as usize,
            h: c.h as usize,
        })
    }

    let (tx, rx) = std::sync::mpsc::channel::<Result<Raw, String>>();
    webview
        .with_webview(move |wv| {
            use webkit2gtk::{SnapshotOptions, SnapshotRegion, WebViewExt};
            wv.inner().snapshot(
                SnapshotRegion::Visible,
                SnapshotOptions::NONE,
                None::<&webkit2gtk::gio::Cancellable>,
                move |res| {
                    let _ = tx.send(
                        res.map_err(|e| format!("PREVIEW_SNAPSHOT_FAILED: {e}"))
                            .and_then(|s| crop(s, &region, viewport)),
                    );
                },
            );
        })
        .map_err(|e| format!("PREVIEW_SNAPSHOT_FAILED: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || {
        let raw = rx
            .recv_timeout(Duration::from_secs(10))
            .map_err(|_| "PREVIEW_SNAPSHOT_FAILED: the view did not answer".to_string())??;
        let rgba = rgba_of_argb32(&raw.data, raw.stride, raw.w, raw.h);
        png_shot(rgba, raw.w as u32, raw.h as u32)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(target_os = "macos")]
async fn snapshot(
    webview: tauri::WebviewWindow,
    region: Region,
    viewport: f64,
) -> Result<Shot, String> {
    use crate::preview_design::{crop_of, png_shot, rgba_of_argb32, Crop};
    use objc2_app_kit::NSImage;
    use objc2_core_foundation::{CGPoint, CGRect, CGSize};
    use objc2_core_graphics::{
        kCGColorSpaceSRGB, CGBitmapContextCreate, CGColorSpace, CGContext, CGImage,
        CGImageAlphaInfo, CGImageByteOrderInfo,
    };
    use objc2_foundation::NSError;
    use objc2_web_kit::WKWebView;

    /// os píxeis cortados (o mesmo ARGB pré-multiplicado do cairo, na ordem da máquina)
    type Raw = (Vec<u8>, Crop);

    fn crop(img: &NSImage, region: &Region, viewport: f64) -> Result<Raw, String> {
        let bad = |what: &str| format!("PREVIEW_SNAPSHOT_FAILED: {what}");
        let img =
            unsafe { img.CGImageForProposedRect_context_hints(std::ptr::null_mut(), None, None) }
                .ok_or_else(|| bad("not an image"))?;
        // em píxeis da fotografia: o zoom e o Retina estão na razão entre a largura dela e a do webview
        let (w, h) = (CGImage::width(Some(&img)), CGImage::height(Some(&img)));
        let c = crop_of(region, viewport, w as i32, h as i32)?;
        let mut data = vec![0u8; c.w as usize * c.h as usize * 4];
        // as cores do ecrã (P3 num Mac) passam a sRGB, que é o que um PNG sem perfil diz
        let space = CGColorSpace::with_name(Some(unsafe { kCGColorSpaceSRGB }));
        let ctx = unsafe {
            CGBitmapContextCreate(
                data.as_mut_ptr().cast(),
                c.w as usize,
                c.h as usize,
                8,
                c.w as usize * 4,
                space.as_deref(),
                CGImageAlphaInfo::PremultipliedFirst.0 | CGImageByteOrderInfo::Order32Little.0,
            )
        }
        .ok_or_else(|| bad("no bitmap"))?;
        // a origem do Core Graphics é em baixo à esquerda
        let at = CGPoint::new(-f64::from(c.x), f64::from(c.y + c.h) - h as f64);
        let all = CGRect::new(at, CGSize::new(w as f64, h as f64));
        CGContext::draw_image(Some(&ctx), all, Some(&img));
        drop(ctx);
        Ok((data, c))
    }

    let (tx, rx) = std::sync::mpsc::channel::<Result<Raw, String>>();
    webview
        .with_webview(move |wv| {
            // o Tauri corre isto na thread da UI, com o webview vivo
            let Some(view) = (unsafe { wv.inner().cast::<WKWebView>().as_ref() }) else {
                return;
            };
            let done = block2::RcBlock::new(move |img: *mut NSImage, err: *mut NSError| {
                let r = match unsafe { (img.as_ref(), err.as_ref()) } {
                    (Some(img), _) => crop(img, &region, viewport),
                    (_, e) => Err(format!(
                        "PREVIEW_SNAPSHOT_FAILED: {}",
                        e.map(|e| e.localizedDescription().to_string())
                            .unwrap_or_default()
                    )),
                };
                let _ = tx.send(r);
            });
            unsafe { view.takeSnapshotWithConfiguration_completionHandler(None, &done) };
        })
        .map_err(|e| format!("PREVIEW_SNAPSHOT_FAILED: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || {
        let (data, c) = rx
            .recv_timeout(std::time::Duration::from_secs(10))
            .map_err(|_| "PREVIEW_SNAPSHOT_FAILED: the view did not answer".to_string())??;
        let rgba = rgba_of_argb32(&data, c.w as usize * 4, c.w as usize, c.h as usize);
        png_shot(rgba, c.w as u32, c.h as u32)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
async fn snapshot(
    _webview: tauri::WebviewWindow,
    _region: Region,
    _viewport: f64,
) -> Result<Shot, String> {
    Err("PREVIEW_SNAPSHOT_UNSUPPORTED".into())
}
