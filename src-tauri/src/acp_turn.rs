//! ADR-0010 A2e: what an ACP agent's turn changed, for the Co-Dev's «N files changed» line and its diff panel.
//!
//! The protocol has no such thing, so the host does it: the working tree is written as a git object when the prompt
//! goes and again when it ends (whatever its end: done, cancelled, failed), and the two are compared — the same
//! [`Checkpoints`] as the Co-Dev's own turns, without a ref ([`Checkpoints::mark`]): these conversations have no
//! rewind, so nothing has to outlive git's own grace for loose objects. Without git there is nothing to show.
//!
//! The page asks for it when the prompt answers ([`Turns::take`]) instead of hearing an event: an event and a
//! command's answer reach the page by different ways, and the turn is closed there as soon as the answer comes.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use tutor_agent::checkpoint::{Checkpoints, FileDiff, TurnDiff};

/// The turn that just ended: its diff, nothing (no file changed, no git), or why it could not be computed.
pub type Ended = Result<Option<TurnDiff>, String>;

/// The turns of one run.
pub struct Turns {
    run: String,
    root: PathBuf,
    /// made on the first turn that finds a repository (the agent may be the one that runs `git init`)
    marks: Mutex<Option<Arc<Checkpoints>>>,
    last: Mutex<Ended>,
}

impl Turns {
    pub fn new(run: &str, root: &Path) -> Self {
        Turns {
            run: run.into(),
            root: root.into(),
            marks: Mutex::new(None),
            last: Mutex::new(Ok(None)),
        }
    }

    fn marks(&self) -> Option<Arc<Checkpoints>> {
        let mut m = self.marks.lock().unwrap();
        if m.is_none() {
            *m = Checkpoints::new(&self.root, &self.run).map(Arc::new);
        }
        m.clone()
    }

    /// The prompt goes: the files as they are now. `None`: not a git repository.
    pub fn begin(&self) -> Option<Result<u32, String>> {
        *self.last.lock().unwrap() = Ok(None);
        Some(self.marks()?.mark("").map(|c| c.id))
    }

    /// The prompt ended: what changed since [`Turns::begin`].
    pub fn end(&self, begun: Option<Result<u32, String>>) {
        let Some(begun) = begun else { return };
        let ended = begun.and_then(|id| match self.marks() {
            Some(m) => m.turn_diff(id),
            None => Ok(None),
        });
        *self.last.lock().unwrap() = ended;
    }

    /// The diff of the turn that just ended (given once).
    pub fn take(&self) -> Ended {
        std::mem::replace(&mut *self.last.lock().unwrap(), Ok(None))
    }

    /// One file of the diff of turn `turn`, whose end is `tree`.
    pub fn file(&self, turn: u32, tree: &str, path: &str) -> Result<FileDiff, String> {
        self.marks()
            .ok_or("the diff of a turn needs a git repository")?
            .file_diff(turn, tree, path)
    }
}
