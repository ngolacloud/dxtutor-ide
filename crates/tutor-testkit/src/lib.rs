//! O que os testes do workspace precisam e não pertence a nenhum crate de produção.
//!
//! Só é dependência de desenvolvimento (`[dev-dependencies]`): nada daqui entra na app.

use std::path::Path;
use std::process::Command;

/// Escreve um programa falso executável SEM que este processo tenha, em momento algum, um descritor
/// de escrita aberto para o ficheiro que os testes vão correr.
///
/// GOTCHA-ETXTBSY: num binário de teste com várias threads, escrever um falso e corrê-lo logo falha
/// de vez em quando com «Text file busy» — o `fork` de outra thread herda o descritor de escrita
/// ainda aberto e o `execve` recusa enquanto esse processo filho viver. Medido nesta máquina com um
/// reprodutor de 8 threads: 18–22 recusas em 3200 escritas directas (e uma falha a sério em ~10
/// corridas de `cargo test -p tutor-platform`, que foi como apareceu), 0 em 9600 quando é o `cp` a
/// criar o ficheiro — o descritor passa a ser dele, e ele já saiu. É o `cp` justamente porque o
/// destino fica um inode NOVO: uma ligação dura ou um `rename` traziam o inode do ficheiro
/// temporário, e o descritor com ele. Correr o falso uma vez como sonda também resolveria, mas
/// estes falsos registam cada chamada que os testes depois verificam.
pub fn write_exec(path: &Path, body: &str) {
    let src = tempfile::NamedTempFile::new().expect("um ficheiro temporário para o falso");
    std::fs::write(src.path(), body).expect("escrever o corpo do falso");
    let o = Command::new("cp")
        .arg(src.path())
        .arg(path)
        .output()
        .expect("o cp, que cria o falso sem um descritor nosso");
    assert!(
        o.status.success(),
        "cp {} {} falhou: {}",
        src.path().display(),
        path.display(),
        String::from_utf8_lossy(&o.stderr)
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755))
            .expect("tornar o falso executável");
    }
}
