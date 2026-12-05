//! The Infra panel's picture of the OPEN project (I1): what the repository itself declares for running,
//! shipping and operating it — the tools on the PATH, the dev container, the Compose files, the
//! Kubernetes / Kustomize / Helm / Delonix manifests, the IaC folders, the environments of
//! `.dxtutor/deploy.json`, the runbooks, the SLOs and the metrics source — and what is missing, so the
//! panel (and Co-Dev, in I4) can offer to add it.
//!
//! Read-only: it reads files and looks tools up on the PATH it is given. Nothing runs, no cluster or
//! container runtime is asked anything (the live state is the panel's next question, per environment,
//! with the user's own kubeconfig).

use serde::Serialize;
use std::path::Path;

/// The tools the panel cares about, in the order it shows them.
pub const TOOLS: [&str; 9] = [
    "docker",
    "podman",
    "delonix",
    "kubectl",
    "helm",
    "tofu",
    "terraform",
    "gh",
    "vault",
];

/// Folders the walk never enters (build output, dependencies, virtual environments).
const SKIP: [&str; 9] = [
    "node_modules",
    "target",
    "vendor",
    "dist",
    "build",
    "venv",
    "__pycache__",
    "out",
    "coverage",
];
/// How deep the walk goes below the root (`deploy/k8s/base/apps` is 4).
const MAX_DEPTH: usize = 5;
/// The most YAML files read, and the biggest one (a generated bundle is not a project's manifest).
const MAX_YAML_FILES: usize = 400;
const MAX_YAML_BYTES: u64 = 512 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tool {
    pub name: String,
    /// where it was found; `None` = not installed
    pub path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComposeFile {
    /// relative to the root, with `/`
    pub path: String,
    pub services: Vec<String>,
    pub ports: Vec<u16>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ManifestKind {
    Kubernetes,
    Kustomize,
    Helm,
    Delonix,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Resource {
    pub api_version: String,
    pub kind: String,
    pub name: String,
    pub namespace: Option<String>,
}

impl Resource {
    /// A Delonix object (`delonix.io/v1`, `gateway.delonix.io/v1alpha1`), not a Kubernetes one.
    pub fn is_delonix(&self) -> bool {
        self.api_version
            .split('/')
            .next()
            .is_some_and(|g| g == "delonix.io" || g.ends_with(".delonix.io"))
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestSet {
    /// the folder, relative to the root (`.` = the root)
    pub dir: String,
    pub kind: ManifestKind,
    /// the files that declare it (relative to the root)
    pub files: Vec<String>,
    /// what the plain YAML declares (a Helm chart's templates are not read: they are not YAML yet)
    pub resources: Vec<Resource>,
    /// the folder the guided deploy applies (`manifests` of `.dxtutor/deploy.json`, `deploy/k8s` by default)
    pub deploy: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    pub name: String,
    pub iac: Option<String>,
    /// the `iac` folder exists
    pub iac_found: bool,
    pub vault_path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunbookInfo {
    pub path: String,
    pub title: String,
    pub steps: usize,
    pub schedule: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SloInfo {
    pub name: String,
    pub objective: f64,
    /// the SLO window (`30d`); `period` because the UI feature may not say the other word (A8)
    pub period: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Infra {
    pub tools: Vec<Tool>,
    /// `.devcontainer/devcontainer.json` or `.devcontainer.json`
    pub devcontainer: Option<String>,
    pub compose: Vec<ComposeFile>,
    pub manifests: Vec<ManifestSet>,
    /// the folder the guided deploy applies
    pub deploy_manifests: String,
    /// the folders the IaC pipeline runs in: `.tf` files, or a Helm chart
    pub iac: Vec<String>,
    pub environments: Vec<Environment>,
    pub runbooks: Vec<RunbookInfo>,
    pub slos: Vec<SloInfo>,
    /// the Prometheus of `.dxtutor/metrics.json`
    pub metrics: Option<String>,
    /// what the project does not have yet: `devcontainer`, `compose`, `manifests`, `environments`,
    /// `runbooks`, `slo`, `metrics` (the panel and Co-Dev offer to add it)
    pub missing: Vec<String>,
    /// files that are there but could not be read (an invalid `.dxtutor/deploy.json`, a broken SLO file)
    pub problems: Vec<String>,
}

fn rel(root: &Path, p: &Path) -> String {
    let r = p
        .strip_prefix(root)
        .map(|r| r.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    if r.is_empty() {
        ".".into()
    } else {
        r
    }
}

fn join(dir: &str, file: &str) -> String {
    if dir == "." {
        file.into()
    } else {
        format!("{dir}/{file}")
    }
}

const COMPOSE_NAMES: [&str; 4] = [
    "compose.yaml",
    "compose.yml",
    "docker-compose.yml",
    "docker-compose.yaml",
];
const KUSTOMIZATION: [&str; 3] = ["kustomization.yaml", "kustomization.yml", "Kustomization"];

/// The documents of a YAML file that look like Kubernetes (or Delonix) objects: `apiVersion` and `kind`.
fn resources(text: &str) -> Vec<Resource> {
    use serde::Deserialize;
    let mut out = vec![];
    for doc in serde_norway::Deserializer::from_str(text) {
        let Ok(v) = serde_norway::Value::deserialize(doc) else {
            // a template or a broken document: what was read before it stays
            break;
        };
        let (Some(api_version), Some(kind)) = (
            v.get("apiVersion").and_then(|x| x.as_str()),
            v.get("kind").and_then(|x| x.as_str()),
        ) else {
            continue;
        };
        let meta = v.get("metadata");
        let name = meta
            .and_then(|m| m.get("name"))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        let namespace = meta
            .and_then(|m| m.get("namespace"))
            .and_then(|x| x.as_str())
            .map(String::from);
        out.push(Resource {
            api_version: api_version.into(),
            kind: kind.into(),
            name,
            namespace,
        });
    }
    out
}

struct Walk<'a> {
    root: &'a Path,
    deploy_dir: String,
    compose: Vec<ComposeFile>,
    manifests: Vec<ManifestSet>,
    yaml_read: usize,
}

impl Walk<'_> {
    fn dir(&mut self, dir: &Path, depth: usize) {
        let Ok(rd) = std::fs::read_dir(dir) else {
            return;
        };
        let mut files = vec![];
        let mut subs = vec![];
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_dir() {
                if depth < MAX_DEPTH && !name.starts_with('.') && !SKIP.contains(&name.as_str()) {
                    subs.push(e.path());
                }
            } else if ft.is_file() {
                files.push(name);
            }
        }
        files.sort();
        subs.sort();
        let d = rel(self.root, dir);

        if let Some(c) = COMPOSE_NAMES.iter().find(|n| files.iter().any(|f| f == *n)) {
            let text = std::fs::read_to_string(dir.join(c)).unwrap_or_default();
            let (services, ports) = tutor_eval::runplan::compose_services(&text);
            self.compose.push(ComposeFile {
                path: join(&d, c),
                services,
                ports,
            });
        }

        // A Helm chart is a unit: its templates are Go templates, not YAML, and nothing below it is another set.
        if files.iter().any(|f| f == "Chart.yaml") {
            self.manifests.push(ManifestSet {
                deploy: d == self.deploy_dir,
                dir: d.clone(),
                kind: ManifestKind::Helm,
                files: vec![join(&d, "Chart.yaml")],
                resources: vec![],
            });
            return;
        }

        let kustomize = files
            .iter()
            .find(|f| KUSTOMIZATION.contains(&f.as_str()))
            .cloned();
        let mut set: Option<ManifestSet> = kustomize.as_ref().map(|k| ManifestSet {
            deploy: d == self.deploy_dir,
            dir: d.clone(),
            kind: ManifestKind::Kustomize,
            files: vec![join(&d, k)],
            resources: vec![],
        });
        for f in &files {
            let yaml = f.ends_with(".yaml") || f.ends_with(".yml");
            if !yaml || COMPOSE_NAMES.contains(&f.as_str()) || KUSTOMIZATION.contains(&f.as_str()) {
                continue;
            }
            if self.yaml_read >= MAX_YAML_FILES {
                break;
            }
            let p = dir.join(f);
            if std::fs::metadata(&p)
                .map(|m| m.len() > MAX_YAML_BYTES)
                .unwrap_or(true)
            {
                continue;
            }
            self.yaml_read += 1;
            let rs = resources(&std::fs::read_to_string(&p).unwrap_or_default());
            if rs.is_empty() {
                continue;
            }
            let s = set.get_or_insert_with(|| ManifestSet {
                deploy: d == self.deploy_dir,
                dir: d.clone(),
                kind: ManifestKind::Kubernetes,
                files: vec![],
                resources: vec![],
            });
            s.files.push(join(&d, f));
            s.resources.extend(rs);
        }
        if let Some(mut s) = set {
            // only Delonix objects, whatever the files are called (`delonix-manifest.dev.yaml`, `manifest/*.yaml`)
            if s.kind == ManifestKind::Kubernetes && s.resources.iter().all(Resource::is_delonix) {
                s.kind = ManifestKind::Delonix;
            }
            self.manifests.push(s);
        }
        for s in subs {
            self.dir(&s, depth + 1);
        }
    }
}

/// What the project at `root` declares. `which` finds a tool on the PATH the IDE uses (the login
/// shell's), or says it is not there.
pub fn overview(root: &Path, which: &dyn Fn(&str) -> Option<String>) -> Infra {
    let mut problems = vec![];
    let deploy = match crate::deploy::load_config(root) {
        Ok(c) => c,
        Err(e) => {
            problems.push(e);
            Default::default()
        }
    };
    let deploy_manifests = deploy
        .manifests
        .clone()
        .map(|m| m.trim_matches('/').trim_start_matches("./").to_string())
        .filter(|m| !m.is_empty())
        .unwrap_or_else(|| "deploy/k8s".into());

    let mut walk = Walk {
        root,
        deploy_dir: deploy_manifests.clone(),
        compose: vec![],
        manifests: vec![],
        yaml_read: 0,
    };
    walk.dir(root, 0);

    let order = |n: &str| match n {
        "local" | "dev" => 0,
        "staging" | "qa" => 1,
        "production" | "prod" => 2,
        _ => 3,
    };
    let mut environments: Vec<Environment> = deploy
        .environments
        .iter()
        .map(|(name, e)| Environment {
            name: name.clone(),
            iac_found: e.iac.as_ref().is_some_and(|d| root.join(d).is_dir()),
            iac: e.iac.clone(),
            vault_path: e.vault_path.clone(),
        })
        .collect();
    environments.sort_by(|a, b| {
        order(&a.name)
            .cmp(&order(&b.name))
            .then_with(|| a.name.cmp(&b.name))
    });

    let runbooks = crate::runbook::list(root)
        .into_iter()
        .map(|r| RunbookInfo {
            path: r.path,
            title: r.title,
            steps: r.steps.len(),
            schedule: r.schedule,
        })
        .collect::<Vec<_>>();
    let slos = match crate::metrics::load_slos(root) {
        Ok(s) => s
            .into_iter()
            .map(|s| SloInfo {
                name: s.name,
                objective: s.objective,
                period: s.window,
            })
            .collect(),
        Err(e) => {
            problems.push(e);
            vec![]
        }
    };
    let metrics = match crate::metrics::load_config(root) {
        Ok(c) => c.and_then(|c| c.prometheus).map(|p| p.url),
        Err(e) => {
            problems.push(e);
            None
        }
    };
    let devcontainer = [".devcontainer/devcontainer.json", ".devcontainer.json"]
        .into_iter()
        .find(|f| root.join(f).is_file())
        .map(String::from);

    let mut missing = vec![];
    let mut lacks = |cond: bool, code: &str| {
        if cond {
            missing.push(code.to_string());
        }
    };
    lacks(devcontainer.is_none(), "devcontainer");
    lacks(walk.compose.is_empty(), "compose");
    lacks(walk.manifests.is_empty(), "manifests");
    lacks(environments.is_empty(), "environments");
    lacks(runbooks.is_empty(), "runbooks");
    lacks(slos.is_empty(), "slo");
    lacks(metrics.is_none(), "metrics");

    Infra {
        tools: TOOLS
            .iter()
            .map(|t| Tool {
                name: (*t).into(),
                path: which(t),
            })
            .collect(),
        devcontainer,
        compose: walk.compose,
        manifests: walk.manifests,
        deploy_manifests,
        iac: tutor_eval::ops::iac_dirs(root),
        environments,
        runbooks,
        slos,
        metrics,
        missing,
        problems,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(root: &Path, rel: &str, text: &str) {
        let p = root.join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, text).unwrap();
    }
    fn none(_: &str) -> Option<String> {
        None
    }

    #[test]
    fn an_empty_folder_lacks_everything_and_reads_nothing() {
        let d = tempfile::tempdir().unwrap();
        let o = overview(d.path(), &none);
        assert_eq!(
            o.missing,
            [
                "devcontainer",
                "compose",
                "manifests",
                "environments",
                "runbooks",
                "slo",
                "metrics"
            ]
        );
        assert!(o.problems.is_empty());
        assert_eq!(o.deploy_manifests, "deploy/k8s");
        assert_eq!(o.tools.len(), TOOLS.len());
        assert!(o.tools.iter().all(|t| t.path.is_none()));
    }

    #[test]
    fn a_platform_project_is_read_whole() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(r, ".devcontainer/devcontainer.json", "{}");
        write(
            r,
            "compose.yaml",
            "services:\n  api:\n    image: x\n    ports: [\"8080:80\"]\n  db:\n    image: y\n",
        );
        write(r, "deploy/k8s/app.yaml", "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\n  namespace: shop\n---\napiVersion: v1\nkind: Service\nmetadata:\n  name: api\n");
        write(r, "deploy/k8s/notes.yaml", "just: data\n");
        write(
            r,
            "deploy/overlays/prod/kustomization.yaml",
            "resources: [../../k8s]\n",
        );
        write(
            r,
            "deploy/overlays/prod/patch.yaml",
            "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\n",
        );
        write(r, "charts/shop/Chart.yaml", "apiVersion: v2\nname: shop\n");
        write(
            r,
            "charts/shop/templates/d.yaml",
            "apiVersion: apps/v1\nkind: {{ .Values.kind }}\n",
        );
        write(
            r,
            "delonix-manifest.dev.yaml",
            "apiVersion: delonix.io/v1\nkind: Container\nmetadata:\n  name: shop\n",
        );
        write(
            r,
            "manifest/gw.yaml",
            "apiVersion: gateway.delonix.io/v1alpha1\nkind: Gateway\nmetadata:\n  name: edge\n---\napiVersion: delonix.io/v1\nkind: Volume\nmetadata:\n  name: data\n",
        );
        write(r, "infra/prod/main.tf", "terraform {}\n");
        write(
            r,
            "node_modules/x/k.yaml",
            "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: hidden\n",
        );
        write(
            r,
            ".dxtutor/deploy.json",
            r#"{"environments":{"production":{"iac":"infra/prod","vaultPath":"apps/shop/production"},"staging":{"iac":"infra/staging"}}}"#,
        );
        write(
            r,
            "runbooks/restart.md",
            "# Restart the API\n\n## 1. Check [check]\n\n```sh\nkubectl get pods\n```\n",
        );
        write(
            r,
            ".dxtutor/slo.json",
            r#"{"services":[{"name":"api","objective":99.9,"errors":"e","total":"t"}]}"#,
        );
        let which = |t: &str| (t == "kubectl").then(|| "/usr/bin/kubectl".to_string());
        let o = overview(r, &which);

        assert_eq!(o.problems, Vec::<String>::new());
        assert_eq!(
            o.devcontainer.as_deref(),
            Some(".devcontainer/devcontainer.json")
        );
        assert_eq!(
            o.compose,
            [ComposeFile {
                path: "compose.yaml".into(),
                services: vec!["api".into(), "db".into()],
                ports: vec![8080]
            }]
        );
        let sets: Vec<(&str, ManifestKind, usize, bool)> = o
            .manifests
            .iter()
            .map(|m| (m.dir.as_str(), m.kind, m.resources.len(), m.deploy))
            .collect();
        assert_eq!(
            sets,
            [
                (".", ManifestKind::Delonix, 1, false),
                ("charts/shop", ManifestKind::Helm, 0, false),
                ("deploy/k8s", ManifestKind::Kubernetes, 2, true),
                ("deploy/overlays/prod", ManifestKind::Kustomize, 1, false),
                ("manifest", ManifestKind::Delonix, 2, false),
            ]
        );
        let k8s = &o.manifests[2];
        assert_eq!(k8s.files, ["deploy/k8s/app.yaml"]);
        assert_eq!(
            k8s.resources[0],
            Resource {
                api_version: "apps/v1".into(),
                kind: "Deployment".into(),
                name: "api".into(),
                namespace: Some("shop".into())
            }
        );
        assert_eq!(
            o.manifests[3].files,
            [
                "deploy/overlays/prod/kustomization.yaml",
                "deploy/overlays/prod/patch.yaml"
            ]
        );
        // a chart is a folder the pipeline runs in (the row opens it); `infra/prod` has the `.tf`
        assert_eq!(o.iac, ["charts/shop", "infra/prod"]);
        let envs: Vec<(&str, bool)> = o
            .environments
            .iter()
            .map(|e| (e.name.as_str(), e.iac_found))
            .collect();
        assert_eq!(envs, [("staging", false), ("production", true)]);
        assert_eq!(
            o.environments[1].vault_path.as_deref(),
            Some("apps/shop/production")
        );
        assert_eq!(o.runbooks.len(), 1);
        assert_eq!(o.runbooks[0].path, "runbooks/restart.md");
        assert_eq!(
            o.slos,
            [SloInfo {
                name: "api".into(),
                objective: 99.9,
                period: "30d".into()
            }]
        );
        assert_eq!(o.missing, ["metrics"]);
        assert_eq!(
            o.tools
                .iter()
                .find(|t| t.name == "kubectl")
                .unwrap()
                .path
                .as_deref(),
            Some("/usr/bin/kubectl")
        );
    }

    #[test]
    fn the_deploy_folder_follows_the_project_setting_and_broken_files_are_reported() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(
            r,
            "k8s/base/d.yaml",
            "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n",
        );
        write(r, ".dxtutor/deploy.json", r#"{"manifests":"./k8s/base/"}"#);
        write(r, ".dxtutor/slo.json", "{ not json");
        let o = overview(r, &none);
        assert_eq!(o.deploy_manifests, "k8s/base");
        assert!(o.manifests[0].deploy);
        assert_eq!(o.problems.len(), 1, "{:?}", o.problems);
        assert!(o.missing.contains(&"slo".to_string()));

        write(r, ".dxtutor/deploy.json", "{ nope");
        let o = overview(r, &none);
        assert!(
            o.problems.iter().any(|p| p.contains("deploy.json")),
            "{:?}",
            o.problems
        );
        assert_eq!(o.deploy_manifests, "deploy/k8s");
    }

    #[test]
    fn a_big_generated_bundle_is_not_read() {
        let d = tempfile::tempdir().unwrap();
        let mut big = String::new();
        while big.len() as u64 <= MAX_YAML_BYTES {
            big.push_str("apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: c\n---\n");
        }
        write(d.path(), "bundle/all.yaml", &big);
        assert!(overview(d.path(), &none).manifests.is_empty());
    }
}
