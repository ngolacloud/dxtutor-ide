//! A captura de uma região da pré-visualização (fase 9b): o adaptador fino sobre o `crate::preview_design`.
//!
//! Só a janela que pede é fotografada, na parte que está à vista (o que a pessoa vê); nada vai a lado nenhum: o PNG
//! volta à UI, que o põe no compositor do Co-Dev para a pessoa enviar ou tirar. No Linux é o `snapshot` do
//! WebKitGTK, pedido na thread da UI (é lá que o webview vive) e cortado lá; a conversão e o PNG fazem-se num
//! `spawn_blocking`. Noutros sistemas responde `PREVIEW_SNAPSHOT_UNSUPPORTED`.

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

#[cfg(not(target_os = "linux"))]
async fn snapshot(
    _webview: tauri::WebviewWindow,
    _region: Region,
    _viewport: f64,
) -> Result<Shot, String> {
    Err("PREVIEW_SNAPSHOT_UNSUPPORTED".into())
}
