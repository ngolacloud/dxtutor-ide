//! O leitor de manifestos das lições de Kubernetes que correm sem cluster (ADR-0019 K8a). PURO: recebe os documentos já
//! lidos e diz o que o Kubernetes recusaria (um campo que não existe, um tipo errado, um selector que não apanha os seus
//! Pods) e o que ele aceitaria sem funcionar (um Service que não escolhe nenhum Pod do programa).
//!
//! É o dxtutor a ler, não o Kubernetes: a saída do programa di-lo ([`Findings::text`]). O esquema ([`SCHEMA`]) segue a API
//! v1.36 nos tipos do curso; um tipo que ele não conhece só tem o `kind`, o `apiVersion` e o nome verificados. Uma referência
//! só se verifica quando o programa traz a outra metade: um Deployment sozinho pode falar de um ConfigMap que não se vê.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::OnceLock;

use serde_json::{Map, Value};

use crate::livecheck::object_name_ok;

/// Os tipos de objecto (`Kind apiVersion campos`) e as formas que eles usam (`Forma campos`). Um campo é `nome:tipo`, com
/// `!` quando é obrigatório. Tipos: `str`, `int`, `bool`, `port`, `portname`, `intstr`, `cron`, `any`, os mapas `labels`,
/// `strs`, `qtys` e `b64`, `qty`, `[T]` (lista), `=a|b` (um destes) ou uma forma.
const SCHEMA: &str = "
kind Pod v1 spec:PodSpec!
kind Deployment apps/v1 spec:DeploymentSpec!
kind ReplicaSet apps/v1 spec:ReplicaSetSpec!
kind StatefulSet apps/v1 spec:StatefulSetSpec!
kind DaemonSet apps/v1 spec:DaemonSetSpec!
kind Job batch/v1 spec:JobSpec!
kind CronJob batch/v1 spec:CronJobSpec!
kind Service v1 spec:ServiceSpec!
kind ConfigMap v1 data:strs binaryData:b64 immutable:bool
kind Secret v1 type:str data:b64 stringData:strs immutable:bool
kind Namespace v1 spec:any
kind ServiceAccount v1 secrets:any imagePullSecrets:[NameRef] automountServiceAccountToken:bool
kind ResourceQuota v1 spec:QuotaSpec
kind LimitRange v1 spec:LimitRangeSpec!
kind Ingress networking.k8s.io/v1 spec:IngressSpec!
kind NetworkPolicy networking.k8s.io/v1 spec:any
kind HorizontalPodAutoscaler autoscaling/v2 spec:any
kind PodDisruptionBudget policy/v1 spec:any
kind PersistentVolumeClaim v1 spec:any
Meta name:str generateName:str namespace:str labels:labels annotations:strs finalizers:[str] creationTimestamp:any ownerReferences:any managedFields:any resourceVersion:any uid:any generation:any
PodSpec containers:[Container]! initContainers:[Container] ephemeralContainers:any volumes:[Volume] restartPolicy:=Always|OnFailure|Never terminationGracePeriodSeconds:int activeDeadlineSeconds:int dnsPolicy:=ClusterFirst|ClusterFirstWithHostNet|Default|None nodeSelector:strs serviceAccountName:str serviceAccount:str automountServiceAccountToken:bool nodeName:str hostNetwork:bool hostPID:bool hostIPC:bool hostUsers:bool shareProcessNamespace:bool securityContext:any imagePullSecrets:[NameRef] hostname:str hostnameOverride:str subdomain:str affinity:any schedulerName:str tolerations:any hostAliases:any priorityClassName:str priority:int dnsConfig:any readinessGates:any runtimeClassName:str enableServiceLinks:bool preemptionPolicy:str overhead:qtys topologySpreadConstraints:any setHostnameAsFQDN:bool os:any schedulingGates:any resourceClaims:any resources:Resources
Container name:str! image:str! command:[str] args:[str] workingDir:str ports:[ContainerPort] envFrom:[EnvFrom] env:[Env] resources:Resources resizePolicy:any restartPolicy:str restartPolicyRules:any volumeMounts:[VolumeMount] volumeDevices:any livenessProbe:Probe readinessProbe:Probe startupProbe:Probe lifecycle:any terminationMessagePath:str terminationMessagePolicy:=File|FallbackToLogsOnError imagePullPolicy:=Always|IfNotPresent|Never securityContext:any stdin:bool stdinOnce:bool tty:bool
ContainerPort name:portname containerPort:port! hostPort:port protocol:=TCP|UDP|SCTP hostIP:str
EnvFrom prefix:str configMapRef:NameRef secretRef:NameRef
Env name:str! value:str valueFrom:EnvSource
EnvSource fieldRef:FieldRef resourceFieldRef:any configMapKeyRef:KeyRef secretKeyRef:KeyRef fileKeyRef:any
FieldRef apiVersion:str fieldPath:str!
KeyRef name:str key:str! optional:bool
NameRef name:str optional:bool
Resources requests:qtys limits:qtys claims:any
VolumeMount name:str! mountPath:str! readOnly:bool subPath:str subPathExpr:str mountPropagation:str recursiveReadOnly:str
Probe exec:Exec httpGet:HttpGet tcpSocket:TcpSocket grpc:any initialDelaySeconds:int periodSeconds:int timeoutSeconds:int successThreshold:int failureThreshold:int terminationGracePeriodSeconds:int
Exec command:[str]
HttpGet path:str port:intstr! host:str scheme:=HTTP|HTTPS httpHeaders:any
TcpSocket port:intstr! host:str
Volume name:str! configMap:ConfigMapVolume secret:SecretVolume emptyDir:EmptyDir persistentVolumeClaim:ClaimVolume hostPath:any projected:any downwardAPI:any csi:any nfs:any iscsi:any ephemeral:any image:any
ConfigMapVolume name:str items:[KeyPath] defaultMode:int optional:bool
SecretVolume secretName:str items:[KeyPath] defaultMode:int optional:bool
KeyPath key:str! path:str! mode:int
EmptyDir medium:str sizeLimit:qty
ClaimVolume claimName:str! readOnly:bool
Template metadata:Meta spec:PodSpec!
Selector matchLabels:labels matchExpressions:[Expression]
Expression key:str! operator:=In|NotIn|Exists|DoesNotExist! values:[str]
DeploymentSpec replicas:int selector:Selector! template:Template! strategy:Strategy minReadySeconds:int revisionHistoryLimit:int progressDeadlineSeconds:int paused:bool
Strategy type:=RollingUpdate|Recreate rollingUpdate:RollingUpdate
RollingUpdate maxSurge:intstr maxUnavailable:intstr
ReplicaSetSpec replicas:int selector:Selector! template:Template! minReadySeconds:int
StatefulSetSpec replicas:int selector:Selector! template:Template! serviceName:str updateStrategy:any volumeClaimTemplates:any podManagementPolicy:=OrderedReady|Parallel minReadySeconds:int revisionHistoryLimit:int persistentVolumeClaimRetentionPolicy:any ordinals:any
DaemonSetSpec selector:Selector! template:Template! updateStrategy:any minReadySeconds:int revisionHistoryLimit:int
JobSpec template:Template! completions:int parallelism:int backoffLimit:int activeDeadlineSeconds:int ttlSecondsAfterFinished:int completionMode:=NonIndexed|Indexed suspend:bool selector:Selector manualSelector:bool podFailurePolicy:any backoffLimitPerIndex:int maxFailedIndexes:int podReplacementPolicy:str successPolicy:any managedBy:str
CronJobSpec schedule:cron! jobTemplate:JobTemplate! timeZone:str startingDeadlineSeconds:int concurrencyPolicy:=Allow|Forbid|Replace suspend:bool successfulJobsHistoryLimit:int failedJobsHistoryLimit:int
JobTemplate metadata:Meta spec:JobSpec!
ServiceSpec type:=ClusterIP|NodePort|LoadBalancer|ExternalName selector:labels ports:[ServicePort] clusterIP:str clusterIPs:[str] externalName:str externalIPs:[str] sessionAffinity:=None|ClientIP sessionAffinityConfig:any externalTrafficPolicy:=Cluster|Local internalTrafficPolicy:=Cluster|Local ipFamilies:[str] ipFamilyPolicy:str publishNotReadyAddresses:bool loadBalancerIP:str loadBalancerClass:str loadBalancerSourceRanges:[str] allocateLoadBalancerNodePorts:bool healthCheckNodePort:int trafficDistribution:str
ServicePort name:str port:port! targetPort:intstr nodePort:port protocol:=TCP|UDP|SCTP appProtocol:str
QuotaSpec hard:qtys scopes:[str] scopeSelector:any
LimitRangeSpec limits:[LimitItem]!
LimitItem type:str! max:qtys min:qtys default:qtys defaultRequest:qtys maxLimitRequestRatio:qtys
IngressSpec ingressClassName:str defaultBackend:Backend tls:[Tls] rules:[IngressRule]
Tls hosts:[str] secretName:str
IngressRule host:str http:IngressHttp
IngressHttp paths:[IngressPath]!
IngressPath path:str pathType:=Exact|Prefix|ImplementationSpecific! backend:Backend!
Backend service:BackendService resource:any
BackendService name:str! port:BackendPort!
BackendPort name:str number:port
";

struct Field {
    name: &'static str,
    ty: &'static str,
    required: bool,
}

struct Schema {
    /// `kind` → (`apiVersion`, os campos além de `apiVersion`, `kind`, `metadata` e `status`).
    kinds: HashMap<&'static str, (&'static str, Vec<Field>)>,
    shapes: HashMap<&'static str, Vec<Field>>,
}

fn schema() -> &'static Schema {
    static S: OnceLock<Schema> = OnceLock::new();
    S.get_or_init(|| {
        let fields = |words: &mut dyn Iterator<Item = &'static str>| -> Vec<Field> {
            words
                .map(|w| {
                    let (name, ty) = w.split_once(':').expect("name:type");
                    Field {
                        name,
                        ty: ty.trim_end_matches('!'),
                        required: ty.ends_with('!'),
                    }
                })
                .collect()
        };
        let (mut kinds, mut shapes) = (HashMap::new(), HashMap::new());
        for line in SCHEMA.lines().filter(|l| !l.is_empty()) {
            let mut words = line.split(' ');
            match words.next().expect("a word") {
                "kind" => {
                    let (kind, api) = (words.next().expect("kind"), words.next().expect("api"));
                    kinds.insert(kind, (api, fields(&mut words)));
                }
                shape => {
                    shapes.insert(shape, fields(&mut words));
                }
            }
        }
        Schema { kinds, shapes }
    })
}

/// Uma coisa errada num objecto.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Finding {
    /// `app.yaml, Pod/menu`.
    pub at: String,
    pub what: String,
    /// O servidor da API recusaria o objecto; `false`: aceita-o, mas o conjunto não funciona como está escrito.
    pub refused: bool,
}

/// O que a leitura encontrou.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Findings(pub Vec<Finding>);

/// Quantos achados se mostram.
const SHOWN: usize = 8;

impl Findings {
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    /// Os achados, um por linha, e quem os diz.
    pub fn text(&self) -> String {
        let mut out: Vec<String> = self
            .0
            .iter()
            .take(SHOWN)
            .map(|f| format!("{}: {}", f.at, f.what))
            .collect();
        if self.0.len() > SHOWN {
            out.push(format!("and {} more", self.0.len() - SHOWN));
        }
        out.push(if self.0.iter().any(|f| f.refused) {
            "dxtutor read these files, without a cluster: Kubernetes would refuse them.".into()
        } else {
            "dxtutor read these files, without a cluster: Kubernetes would accept them, but they would not work together.".into()
        });
        out.join("\n")
    }
}

/// Um documento e o ficheiro donde veio.
pub struct Doc<'a> {
    pub file: &'a str,
    pub value: &'a Value,
}

/// `Pod/menu`, para as mensagens e o resumo.
pub fn label(d: &Value) -> String {
    let kind = str_at(d, "kind").unwrap_or("object without kind");
    let name = d
        .get("metadata")
        .and_then(|m| str_at(m, "name").or_else(|| str_at(m, "generateName")));
    match name {
        Some(n) => format!("{kind}/{n}"),
        None => kind.to_string(),
    }
}

/// Lê os objectos de um programa: cada um por si e, se nenhum seria recusado, uns contra os outros.
pub fn read(docs: &[Doc]) -> Findings {
    let mut out = Vec::new();
    for d in docs {
        let mut r = Reader {
            at: format!("{}, {}", d.file, label(d.value)),
            out: &mut out,
        };
        r.object(d.value);
    }
    if out.is_empty() {
        across(docs, &mut out);
    }
    Findings(out)
}

fn str_at<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str)
}

fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key).and_then(Value::as_array).map_or(&[], |a| a)
}

/// O valor como o aluno o reconhece, com o seu tipo.
fn found(v: &Value) -> String {
    match v {
        Value::Null => "nothing".into(),
        Value::Bool(b) => format!("the boolean {b}"),
        Value::Number(n) => format!("the number {n}"),
        Value::String(s) => format!("the text \"{s}\""),
        Value::Array(_) => "a list".into(),
        Value::Object(_) => "a mapping".into(),
    }
}

struct Reader<'a> {
    at: String,
    out: &'a mut Vec<Finding>,
}

impl Reader<'_> {
    fn bad(&mut self, what: String) {
        self.out.push(Finding {
            at: self.at.clone(),
            what,
            refused: true,
        });
    }

    fn object(&mut self, d: &Value) {
        let Some(m) = d.as_object() else {
            return self.bad(format!("an object is a mapping, but this is {}", found(d)));
        };
        let (Some(kind), Some(api)) = (str_at(d, "kind"), str_at(d, "apiVersion")) else {
            for key in ["apiVersion", "kind"] {
                if str_at(d, key).is_none() {
                    self.bad(format!("`{key}` is missing: every object needs it"));
                }
            }
            return;
        };
        match d.get("metadata") {
            Some(meta) if meta.is_object() => {
                self.shape(meta, "Meta", "metadata");
                match str_at(meta, "name") {
                    None if str_at(meta, "generateName").is_none() => {
                        self.bad("`metadata.name` is missing: every object needs a name".into())
                    }
                    Some(n) if kind == "Service" && !label_name(n) => self.bad(format!(
                        "`metadata.name`: \"{n}\" is not a Service name (lower case letters, digits and `-`, starting with a letter, at most 63)"
                    )),
                    Some(n) if !object_name_ok(n) => self.bad(format!(
                        "`metadata.name`: \"{n}\" is not a name (lower case letters, digits, `-` and `.`, starting and ending with a letter or a digit)"
                    )),
                    _ => {}
                }
            }
            Some(v) if !v.is_null() => self.bad(format!(
                "`metadata`: expected a mapping, found {}",
                found(v)
            )),
            _ => self.bad("`metadata` is missing: every object needs a name".into()),
        }
        let s = schema();
        let Some((right, fields)) = s.kinds.get(kind) else {
            if let Some(near) = closest(kind, s.kinds.keys().copied()) {
                self.bad(format!(
                    "`kind`: there is no \"{kind}\" (did you mean \"{near}\"?)"
                ));
            }
            return;
        };
        if api != *right {
            return self.bad(format!(
                "no matches for kind \"{kind}\" in version \"{api}\": its `apiVersion` is `{right}`"
            ));
        }
        let rest: Map<String, Value> = m
            .iter()
            .filter(|(k, _)| !matches!(k.as_str(), "apiVersion" | "kind" | "metadata" | "status"))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        let before = self.out.len();
        self.fields(&rest, fields, "");
        // As regras sobre valores só quando a forma está certa: um campo no sítio errado explica-se uma vez.
        if self.out.len() == before {
            self.rules(kind, d);
        }
    }

    fn shape(&mut self, v: &Value, shape: &str, at: &str) {
        match v.as_object() {
            Some(m) => self.fields(m, &schema().shapes[shape], at),
            None => self.bad(format!("`{at}`: expected a mapping, found {}", found(v))),
        }
    }

    fn fields(&mut self, m: &Map<String, Value>, fields: &[Field], at: &str) {
        let path = |name: &str| {
            if at.is_empty() {
                name.to_string()
            } else {
                format!("{at}.{name}")
            }
        };
        for (k, v) in m {
            match fields.iter().find(|f| f.name == k) {
                Some(f) => {
                    if !v.is_null() {
                        self.value(v, f.ty, &path(k));
                    }
                }
                None => {
                    let hint = closest(k, fields.iter().map(|f| f.name))
                        .map(|n| format!(" (did you mean `{n}`?)"))
                        .unwrap_or_default();
                    self.bad(format!("unknown field `{}`{hint}", path(k)));
                }
            }
        }
        for f in fields.iter().filter(|f| f.required) {
            let empty = match m.get(f.name) {
                None | Some(Value::Null) => true,
                Some(Value::Array(a)) => a.is_empty(),
                _ => false,
            };
            if empty {
                self.bad(format!("`{}` is missing: it is required", path(f.name)));
            }
        }
    }

    fn value(&mut self, v: &Value, ty: &str, at: &str) {
        let expected = |what: &str| format!("`{at}`: expected {what}, found {}", found(v));
        if let Some(of) = ty.strip_prefix('[').and_then(|t| t.strip_suffix(']')) {
            match v.as_array() {
                Some(items) => {
                    for (i, item) in items.iter().enumerate() {
                        self.value(item, of, &format!("{at}[{i}]"));
                    }
                }
                None => self.bad(expected("a list (each entry starts with `- `)")),
            }
            return;
        }
        if let Some(options) = ty.strip_prefix('=') {
            if !v
                .as_str()
                .is_some_and(|s| options.split('|').any(|o| o == s))
            {
                self.bad(expected(&format!("one of {}", options.replace('|', ", "))));
            }
            return;
        }
        match ty {
            "any" => {}
            "str" => {
                if !v.is_string() {
                    self.bad(format!("{}{}", expected("text"), quote_it(v)));
                }
            }
            "bool" => {
                if !v.is_boolean() {
                    self.bad(expected("true or false"));
                }
            }
            "int" => match v.as_i64() {
                Some(n) if n >= 0 => {}
                Some(_) => self.bad(expected("a number that is not negative")),
                None => self.bad(expected("a whole number")),
            },
            "port" => match v.as_i64() {
                Some(1..=65535) => {}
                Some(_) => self.bad(expected("a port from 1 to 65535")),
                None => self.bad(expected("a port number")),
            },
            "portname" => {
                if !v.as_str().is_some_and(port_name) {
                    self.bad(expected(
                        "a port name (at most 15 lower case letters, digits and `-`)",
                    ));
                }
            }
            "intstr" => {
                if !(v.as_i64().is_some_and(|n| n >= 0) || v.is_string()) {
                    self.bad(expected("a number or text"));
                }
            }
            "cron" => {
                if !v.as_str().is_some_and(cron_ok) {
                    self.bad(expected("a schedule of five fields, as in \"30 2 * * *\""));
                }
            }
            "qty" => {
                if !quantity_ok(v) {
                    self.bad(expected("a quantity, as in 250m, 0.5, 64Mi or 1Gi"));
                }
            }
            "strs" | "labels" | "qtys" | "b64" => {
                let Some(m) = v.as_object() else {
                    return self.bad(expected("a mapping"));
                };
                for (k, x) in m {
                    let at = format!("{at}.{k}");
                    match ty {
                        "qtys" => self.value(x, "qty", &at),
                        _ => {
                            self.value(x, "str", &at);
                            let Some(s) = x.as_str() else { continue };
                            if ty == "b64" && !base64_ok(s) {
                                self.bad(format!("`{at}`: \"{s}\" is not base64 (`stringData` takes the plain text)"));
                            }
                            if ty == "labels" && !label_value(s) {
                                self.bad(format!("`{at}`: \"{s}\" is not a label value (at most 63 letters, digits, `-`, `_` and `.`)"));
                            }
                        }
                    }
                    if ty == "labels" && !label_key(k) {
                        self.bad(format!("`{at}`: \"{k}\" is not a label key"));
                    }
                }
            }
            shape => self.shape(v, shape, at),
        }
    }

    /// As regras que o servidor da API aplica depois de ler os campos.
    fn rules(&mut self, kind: &str, d: &Value) {
        if let Some((spec, at)) = pod_spec(d) {
            self.pod(spec, &at);
            let policy = str_at(spec, "restartPolicy").unwrap_or("Always");
            match kind {
                "Job" | "CronJob" if policy == "Always" => self.bad(format!(
                    "`{at}.restartPolicy`: a {kind} needs `OnFailure` or `Never` (without it, Pods use `Always`)"
                )),
                "Deployment" | "ReplicaSet" | "StatefulSet" | "DaemonSet" if policy != "Always" => {
                    self.bad(format!(
                        "`{at}.restartPolicy`: a {kind} only takes `Always`, found \"{policy}\""
                    ))
                }
                _ => {}
            }
        }
        let empty = Value::Null;
        let spec = d.get("spec").unwrap_or(&empty);
        match kind {
            "Deployment" | "ReplicaSet" | "StatefulSet" | "DaemonSet" => {
                let labels = strings(spec.pointer("/template/metadata/labels"));
                let wanted = strings(spec.pointer("/selector/matchLabels"));
                if wanted.is_empty() && list(&spec["selector"], "matchExpressions").is_empty() {
                    self.bad(
                        "`spec.selector` is empty: it has to select the Pods of the template"
                            .into(),
                    );
                }
                for (k, v) in &wanted {
                    if labels.get(k) != Some(v) {
                        self.bad(format!(
                            "`spec.selector` does not match the template's labels: it wants `{k}: {v}`, and `spec.template.metadata.labels` has {}",
                            shown_labels(&labels)
                        ));
                    }
                }
                if kind == "Deployment" {
                    self.strategy(spec);
                }
            }
            "Service" => self.service(spec),
            "Ingress" => {
                for (i, r) in list(spec, "rules").iter().enumerate() {
                    for (j, p) in r
                        .get("http")
                        .map_or(&[][..], |h| list(h, "paths"))
                        .iter()
                        .enumerate()
                    {
                        let at = format!("spec.rules[{i}].http.paths[{j}]");
                        let path = str_at(p, "path").unwrap_or("");
                        if str_at(p, "pathType") != Some("ImplementationSpecific")
                            && !path.starts_with('/')
                        {
                            self.bad(format!("`{at}.path`: \"{path}\" has to start with `/`"));
                        }
                        let port = p
                            .pointer("/backend/service/port")
                            .and_then(Value::as_object);
                        if port.is_some_and(|p| p.contains_key("name") == p.contains_key("number"))
                        {
                            self.bad(format!("`{at}.backend.service.port`: say the `name` or the `number`, one of them"));
                        }
                    }
                }
            }
            _ => {}
        }
    }

    fn strategy(&mut self, spec: &Value) {
        let Some(s) = spec.get("strategy") else {
            return;
        };
        let rolling = s.get("rollingUpdate").filter(|r| !r.is_null());
        if str_at(s, "type") == Some("Recreate") && rolling.is_some() {
            self.bad("`spec.strategy.rollingUpdate` is only for `type: RollingUpdate`".into());
        }
        let zero = |k: &str| {
            rolling
                .and_then(|r| r.get(k))
                .is_some_and(|v| v.as_i64() == Some(0) || v.as_str() == Some("0%"))
        };
        if zero("maxSurge") && zero("maxUnavailable") {
            self.bad("`spec.strategy.rollingUpdate`: `maxSurge` and `maxUnavailable` cannot both be 0, or no Pod could ever be replaced".into());
        }
        if let Some(limit) = spec.get("progressDeadlineSeconds").and_then(Value::as_i64) {
            let ready = spec
                .get("minReadySeconds")
                .and_then(Value::as_i64)
                .unwrap_or(0);
            if limit <= ready {
                self.bad(format!("`spec.progressDeadlineSeconds` ({limit}) has to be greater than `minReadySeconds` ({ready})"));
            }
        }
    }

    fn service(&mut self, spec: &Value) {
        let kind = str_at(spec, "type").unwrap_or("ClusterIP");
        let ports = list(spec, "ports");
        if ports.is_empty() && kind != "ExternalName" && str_at(spec, "clusterIP") != Some("None") {
            self.bad("`spec.ports` is missing: it is required".into());
        }
        let mut names = BTreeSet::new();
        for (i, p) in ports.iter().enumerate() {
            match str_at(p, "name") {
                None if ports.len() > 1 => self.bad(format!(
                    "`spec.ports[{i}].name` is missing: a Service with more than one port names each of them"
                )),
                Some(n) if !names.insert(n) => {
                    self.bad(format!("`spec.ports[{i}].name`: \"{n}\" is used twice"))
                }
                _ => {}
            }
            if let Some(n) = p.get("nodePort").and_then(Value::as_i64) {
                if !matches!(kind, "NodePort" | "LoadBalancer") {
                    self.bad(format!("`spec.ports[{i}].nodePort` is only for `type: NodePort`, and this Service is a {kind}"));
                } else if !(30000..=32767).contains(&n) {
                    self.bad(format!(
                        "`spec.ports[{i}].nodePort`: {n} is not in the range 30000-32767"
                    ));
                }
            }
        }
    }

    fn pod(&mut self, spec: &Value, at: &str) {
        let mut volumes = BTreeSet::new();
        for (i, v) in list(spec, "volumes").iter().enumerate() {
            let name = str_at(v, "name").unwrap_or("");
            if !volumes.insert(name) {
                self.bad(format!(
                    "`{at}.volumes[{i}].name`: \"{name}\" is used twice"
                ));
            }
        }
        let mut names = BTreeSet::new();
        for group in ["initContainers", "containers"] {
            for (i, c) in list(spec, group).iter().enumerate() {
                let at = format!("{at}.{group}[{i}]");
                let name = str_at(c, "name").unwrap_or("");
                if !names.insert(name) {
                    self.bad(format!("`{at}.name`: \"{name}\" is used twice"));
                } else if !label_name(name) && !name.starts_with(|c: char| c.is_ascii_digit()) {
                    self.bad(format!("`{at}.name`: \"{name}\" is not a container name (lower case letters, digits and `-`)"));
                }
                self.container(c, &at, &volumes);
            }
        }
    }

    fn container(&mut self, c: &Value, at: &str, volumes: &BTreeSet<&str>) {
        let mut ports = BTreeSet::new();
        for (i, p) in list(c, "ports").iter().enumerate() {
            if let Some(n) = str_at(p, "name") {
                if !ports.insert(n) {
                    self.bad(format!("`{at}.ports[{i}].name`: \"{n}\" is used twice"));
                }
            }
        }
        for (i, m) in list(c, "volumeMounts").iter().enumerate() {
            let name = str_at(m, "name").unwrap_or("");
            if !volumes.contains(name) {
                self.bad(format!(
                    "`{at}.volumeMounts[{i}].name`: \"{name}\" is not one of the Pod's `volumes`"
                ));
            }
        }
        for (i, e) in list(c, "env").iter().enumerate() {
            if e.get("value").is_some() && e.get("valueFrom").is_some_and(|v| !v.is_null()) {
                self.bad(format!(
                    "`{at}.env[{i}]`: `value` and `valueFrom` cannot be together"
                ));
            }
        }
        for probe in ["livenessProbe", "readinessProbe", "startupProbe"] {
            let Some(p) = c.get(probe).filter(|p| !p.is_null()) else {
                continue;
            };
            let ways = ["exec", "httpGet", "tcpSocket", "grpc"];
            if ways.iter().filter(|w| p.get(**w).is_some()).count() != 1 {
                self.bad(format!(
                    "`{at}.{probe}` needs one way to check: `httpGet`, `exec`, `tcpSocket` or `grpc`"
                ));
            }
            let success = p
                .get("successThreshold")
                .and_then(Value::as_i64)
                .unwrap_or(1);
            if probe != "readinessProbe" && success != 1 {
                self.bad(format!("`{at}.{probe}.successThreshold` must be 1"));
            }
            if let Some(n) = p.pointer("/httpGet/port").and_then(Value::as_str) {
                if !ports.contains(n) {
                    self.out.push(Finding {
                        at: self.at.clone(),
                        what: format!("`{at}.{probe}.httpGet.port`: no port of the container is named \"{n}\""),
                        refused: false,
                    });
                }
            }
        }
        let amounts = |k: &str| {
            c.pointer(&format!("/resources/{k}"))
                .and_then(Value::as_object)
        };
        if let (Some(requests), Some(limits)) = (amounts("requests"), amounts("limits")) {
            for (k, r) in requests {
                let Some(l) = limits.get(k) else { continue };
                if quantity(r).zip(quantity(l)).is_some_and(|(r, l)| r > l) {
                    self.bad(format!(
                        "`{at}.resources.requests.{k}`: {} is more than the limit, {}",
                        plain(r),
                        plain(l)
                    ));
                }
            }
        }
    }
}

/// O que escrever para um número ou um booleano passar a texto.
fn quote_it(v: &Value) -> String {
    match v {
        Value::Bool(_) | Value::Number(_) => format!(" (write it in quotes: \"{v}\")"),
        _ => String::new(),
    }
}

fn plain(v: &Value) -> String {
    v.as_str().map_or_else(|| v.to_string(), str::to_string)
}

fn strings(v: Option<&Value>) -> BTreeMap<String, String> {
    v.and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string())))
        .collect()
}

fn shown_labels(l: &BTreeMap<String, String>) -> String {
    if l.is_empty() {
        return "no labels".into();
    }
    l.iter()
        .map(|(k, v)| format!("`{k}: {v}`"))
        .collect::<Vec<_>>()
        .join(", ")
}

/// O `PodSpec` de um objecto e o caminho até ele.
fn pod_spec(d: &Value) -> Option<(&Value, String)> {
    let at = match str_at(d, "kind")? {
        "Pod" => "/spec",
        "CronJob" => "/spec/jobTemplate/spec/template/spec",
        "Deployment" | "ReplicaSet" | "StatefulSet" | "DaemonSet" | "Job" => "/spec/template/spec",
        _ => return None,
    };
    Some((d.pointer(at)?, at[1..].replace('/', ".")))
}

/// As etiquetas com que os Pods de um objecto nascem.
fn pod_labels(d: &Value) -> Option<BTreeMap<String, String>> {
    let at = match str_at(d, "kind")? {
        "Pod" => "/metadata/labels",
        "CronJob" => "/spec/jobTemplate/spec/template/metadata/labels",
        "Deployment" | "ReplicaSet" | "StatefulSet" | "DaemonSet" | "Job" => {
            "/spec/template/metadata/labels"
        }
        _ => return None,
    };
    Some(strings(d.pointer(at)))
}

fn namespace(d: &Value) -> &str {
    d.pointer("/metadata/namespace")
        .and_then(Value::as_str)
        .unwrap_or("default")
}

/// As referências entre os objectos do programa.
fn across(docs: &[Doc], out: &mut Vec<Finding>) {
    let mut seen = BTreeSet::new();
    let of = |kind: &'static str, ns: &str| -> Vec<&Value> {
        docs.iter()
            .map(|d| d.value)
            .filter(|v| str_at(v, "kind") == Some(kind) && namespace(v) == ns)
            .collect()
    };
    for d in docs {
        let ns = namespace(d.value);
        let mut say = |what: String| {
            out.push(Finding {
                at: format!("{}, {}", d.file, label(d.value)),
                what,
                refused: false,
            })
        };
        if !seen.insert((ns.to_string(), label(d.value))) {
            say(
                "there are two objects with this kind and name: the second would replace the first"
                    .into(),
            );
        }
        if let Some((spec, at)) = pod_spec(d.value) {
            let mut refs: Vec<(&'static str, String, &str, Option<&str>)> = Vec::new();
            for group in ["initContainers", "containers"] {
                for (i, c) in list(spec, group).iter().enumerate() {
                    let at = format!("{at}.{group}[{i}]");
                    for (j, e) in list(c, "env").iter().enumerate() {
                        for (key, kind) in
                            [("configMapKeyRef", "ConfigMap"), ("secretKeyRef", "Secret")]
                        {
                            let r = e.get("valueFrom").and_then(|v| v.get(key));
                            if let Some((r, name)) = r.and_then(|r| Some((r, wanted(r, "name")?))) {
                                refs.push((
                                    kind,
                                    format!("{at}.env[{j}].valueFrom.{key}"),
                                    name,
                                    str_at(r, "key"),
                                ));
                            }
                        }
                    }
                    for (j, e) in list(c, "envFrom").iter().enumerate() {
                        for (key, kind) in [("configMapRef", "ConfigMap"), ("secretRef", "Secret")]
                        {
                            if let Some(name) = e.get(key).and_then(|r| wanted(r, "name")) {
                                refs.push((kind, format!("{at}.envFrom[{j}].{key}"), name, None));
                            }
                        }
                    }
                }
            }
            for (i, v) in list(spec, "volumes").iter().enumerate() {
                for (key, field, kind) in [
                    ("configMap", "name", "ConfigMap"),
                    ("secret", "secretName", "Secret"),
                ] {
                    if let Some(name) = v.get(key).and_then(|r| wanted(r, field)) {
                        refs.push((kind, format!("{at}.volumes[{i}].{key}"), name, None));
                    }
                }
            }
            for (kind, at, name, key) in refs {
                let all = of(kind, ns);
                let Some(one) = all.iter().find(|o| object_name(o) == name) else {
                    if !all.is_empty() {
                        say(format!(
                            "`{at}`: there is no {kind} \"{name}\" here, only {}",
                            names(&all)
                        ));
                    }
                    continue;
                };
                let Some(key) = key else { continue };
                let keys: Vec<&String> = ["data", "stringData", "binaryData"]
                    .iter()
                    .filter_map(|f| one.get(*f)?.as_object())
                    .flat_map(Map::keys)
                    .collect();
                if !keys.iter().any(|k| *k == key) {
                    let has = keys
                        .iter()
                        .map(|k| format!("`{k}`"))
                        .collect::<Vec<_>>()
                        .join(", ");
                    say(format!(
                        "`{at}`: {kind} \"{name}\" has no key `{key}` (it has {})",
                        if has.is_empty() { "none" } else { &has }
                    ));
                }
            }
        }
        match str_at(d.value, "kind") {
            Some("Service") => {
                let wants = strings(d.value.pointer("/spec/selector"));
                let pods: Vec<(&Value, BTreeMap<String, String>)> = docs
                    .iter()
                    .map(|p| p.value)
                    .filter(|p| namespace(p) == ns)
                    .filter_map(|p| Some((p, pod_labels(p)?)))
                    .collect();
                if wants.is_empty() || pods.is_empty() {
                    continue;
                }
                let chosen: Vec<&Value> = pods
                    .iter()
                    .filter(|(_, l)| wants.iter().all(|(k, v)| l.get(k) == Some(v)))
                    .map(|(p, _)| *p)
                    .collect();
                if chosen.is_empty() {
                    let have = pods
                        .iter()
                        .map(|(p, l)| format!("{} has {}", label(p), shown_labels(l)))
                        .collect::<Vec<_>>()
                        .join("; ");
                    say(format!(
                        "`spec.selector` ({}) selects no Pod: {have}",
                        shown_labels(&wants)
                    ));
                    continue;
                }
                for (i, p) in d
                    .value
                    .get("spec")
                    .map_or(&[][..], |s| list(s, "ports"))
                    .iter()
                    .enumerate()
                {
                    let Some(name) = str_at(p, "targetPort") else {
                        continue;
                    };
                    let named = chosen
                        .iter()
                        .filter_map(|c| pod_spec(c))
                        .flat_map(|(s, _)| list(s, "containers"))
                        .flat_map(|c| list(c, "ports"))
                        .any(|p| str_at(p, "name") == Some(name));
                    if !named {
                        say(format!("`spec.ports[{i}].targetPort`: no port of the selected Pods is named \"{name}\""));
                    }
                }
            }
            Some("Ingress") => {
                let services = of("Service", ns);
                if services.is_empty() {
                    continue;
                }
                let rules = d.value.get("spec").map_or(&[][..], |s| list(s, "rules"));
                for (i, r) in rules.iter().enumerate() {
                    for (j, p) in r
                        .get("http")
                        .map_or(&[][..], |h| list(h, "paths"))
                        .iter()
                        .enumerate()
                    {
                        let at = format!("spec.rules[{i}].http.paths[{j}].backend.service");
                        let Some(b) = p.pointer("/backend/service") else {
                            continue;
                        };
                        let name = str_at(b, "name").unwrap_or("");
                        let Some(s) = services.iter().find(|s| object_name(s) == name) else {
                            say(format!(
                                "`{at}`: there is no Service \"{name}\" here, only {}",
                                names(&services)
                            ));
                            continue;
                        };
                        let ports = s.get("spec").map_or(&[][..], |s| list(s, "ports"));
                        let port = &b["port"];
                        let ok = ports.iter().any(|p| match str_at(port, "name") {
                            Some(n) => str_at(p, "name") == Some(n),
                            None => p.get("port") == port.get("number"),
                        });
                        if !ok {
                            let asked = port
                                .get("name")
                                .or(port.get("number"))
                                .map(plain)
                                .unwrap_or_default();
                            say(format!(
                                "`{at}.port`: Service \"{name}\" has no port {asked}"
                            ));
                        }
                    }
                }
            }
            _ => {}
        }
    }
}

/// O nome que uma referência pede, se não for opcional.
fn wanted<'a>(r: &'a Value, field: &str) -> Option<&'a str> {
    if r.get("optional").and_then(Value::as_bool) == Some(true) {
        return None;
    }
    str_at(r, field)
}

fn object_name(d: &Value) -> &str {
    d.pointer("/metadata/name")
        .and_then(Value::as_str)
        .unwrap_or("")
}

fn names(all: &[&Value]) -> String {
    all.iter()
        .map(|o| format!("\"{}\"", object_name(o)))
        .collect::<Vec<_>>()
        .join(", ")
}

/// Um rótulo DNS que começa por uma letra (o nome de um Service).
fn label_name(n: &str) -> bool {
    n.len() <= 63
        && !n.contains('.')
        && n.starts_with(|c: char| c.is_ascii_lowercase())
        && object_name_ok(n)
}

fn port_name(n: &str) -> bool {
    (1..=15).contains(&n.len())
        && n.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && n.chars().any(|c| c.is_ascii_lowercase())
        && !n.starts_with('-')
        && !n.ends_with('-')
        && !n.contains("--")
}

fn label_value(v: &str) -> bool {
    let edge = |c: char| c.is_ascii_alphanumeric();
    v.is_empty()
        || (v.len() <= 63
            && v.starts_with(edge)
            && v.ends_with(edge)
            && v.chars().all(|c| edge(c) || matches!(c, '-' | '_' | '.')))
}

fn label_key(k: &str) -> bool {
    let (prefix, name) = match k.split_once('/') {
        Some((p, n)) => (Some(p), n),
        None => (None, k),
    };
    !name.is_empty() && label_value(name) && prefix.is_none_or(object_name_ok)
}

fn cron_ok(s: &str) -> bool {
    if let Some(name) = s.strip_prefix('@') {
        return matches!(
            name,
            "yearly" | "annually" | "monthly" | "weekly" | "daily" | "midnight" | "hourly"
        );
    }
    let fields: Vec<&str> = s.split_whitespace().collect();
    fields.len() == 5
        && fields.iter().all(|f| {
            f.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '*' | '/' | ',' | '-' | '?'))
        })
}

fn base64_ok(s: &str) -> bool {
    let s: String = s.chars().filter(|c| !matches!(c, '\n' | '\r')).collect();
    let body = s.trim_end_matches('=');
    s.len().is_multiple_of(4)
        && s.len() - body.len() <= 2
        && body
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '/'))
}

/// Uma quantidade em unidades (`250m` = 0,25; `1Ki` = 1024).
fn quantity(v: &Value) -> Option<f64> {
    let s = match v {
        Value::Number(n) => return n.as_f64(),
        Value::String(s) => s,
        _ => return None,
    };
    let end = s
        .find(|c: char| !(c.is_ascii_digit() || matches!(c, '.' | '+' | '-')))
        .unwrap_or(s.len());
    let (number, suffix) = s.split_at(end);
    let unit = match suffix {
        "" => 1.0,
        "n" => 1e-9,
        "u" => 1e-6,
        "m" => 1e-3,
        "k" => 1e3,
        "M" => 1e6,
        "G" => 1e9,
        "T" => 1e12,
        "P" => 1e15,
        "E" => 1e18,
        "Ki" => 1024.0,
        "Mi" => 1024f64.powi(2),
        "Gi" => 1024f64.powi(3),
        "Ti" => 1024f64.powi(4),
        "Pi" => 1024f64.powi(5),
        "Ei" => 1024f64.powi(6),
        e => 10f64.powi(e.strip_prefix(['e', 'E'])?.parse().ok()?),
    };
    Some(number.parse::<f64>().ok()? * unit)
}

fn quantity_ok(v: &Value) -> bool {
    quantity(v).is_some_and(|q| q >= 0.0)
}

/// O nome conhecido mais parecido com `word`: igual a menos das maiúsculas, ou a uma ou duas letras.
fn closest<'a>(word: &str, known: impl Iterator<Item = &'a str>) -> Option<&'a str> {
    let w = word.to_lowercase();
    let most = match w.chars().count() {
        0..=2 => 0,
        3..=4 => 1,
        _ => 2,
    };
    known
        .map(|k| (distance(&w, &k.to_lowercase()), k))
        .filter(|(d, _)| *d <= most)
        .min()
        .map(|(_, k)| k)
}

fn distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.chars().enumerate() {
        let mut last = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let next = (last + usize::from(x != *y))
                .min(row[j] + 1)
                .min(row[j + 1] + 1);
            last = row[j + 1];
            row[j + 1] = next;
        }
    }
    row[b.len()]
}

/// O texto como o `kubectl` o lê: ele segue o YAML 1.1, onde `yes`, `on`, `no` e `off` sem aspas são booleanos e `0644` é
/// um número octal. As linhas de um bloco de texto (`|`, `>`) ficam como estão.
pub fn as_kubectl_reads(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut block: Option<usize> = None;
    for line in text.split_inclusive('\n') {
        let indent = line.len() - line.trim_start().len();
        if let Some(of) = block {
            if line.trim().is_empty() || indent > of {
                out.push_str(line);
                continue;
            }
            block = None;
        }
        let body = line.trim_end();
        let code = body.split(" #").next().unwrap_or(body).trim_end();
        let word = code.rsplit(' ').next().unwrap_or("");
        let before = code[..code.len() - word.len()].trim_end();
        let is_value = before.ends_with(':') || before.ends_with('-');
        if is_value && word.starts_with(['|', '>']) {
            block = Some(indent);
        }
        let read = match word.to_ascii_lowercase().as_str() {
            _ if !is_value => None,
            "yes" | "on" => Some("true".to_string()),
            "no" | "off" => Some("false".to_string()),
            w if w.len() > 1
                && w.starts_with('0')
                && w.chars().all(|c| ('0'..='7').contains(&c)) =>
            {
                i64::from_str_radix(w, 8).ok().map(|n| n.to_string())
            }
            _ => None,
        };
        match read {
            Some(r) => {
                let start = code.len() - word.len();
                out.push_str(&line[..start]);
                out.push_str(&r);
                out.push_str(&line[code.len()..]);
            }
            None => out.push_str(line),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn read_all(docs: &[Value]) -> Findings {
        read(
            &docs
                .iter()
                .map(|value| Doc {
                    file: "app.yaml",
                    value,
                })
                .collect::<Vec<_>>(),
        )
    }

    /// O que está errado em `d`, sem o ficheiro à frente.
    fn wrong(docs: &[Value]) -> Vec<String> {
        read_all(docs).0.into_iter().map(|f| f.what).collect()
    }

    fn pod() -> Value {
        json!({"apiVersion": "v1", "kind": "Pod", "metadata": {"name": "menu", "labels": {"app": "menu"}},
            "spec": {"containers": [{"name": "menu", "image": "nginx:1.27.5-alpine", "ports": [{"name": "http", "containerPort": 80}]}]}})
    }

    fn deployment() -> Value {
        let mut spec = pod()["spec"].clone();
        spec["restartPolicy"] = json!("Always");
        json!({"apiVersion": "apps/v1", "kind": "Deployment", "metadata": {"name": "menu"},
            "spec": {"replicas": 2, "selector": {"matchLabels": {"app": "menu"}},
                "template": {"metadata": {"labels": {"app": "menu"}}, "spec": spec}}})
    }

    fn set(mut v: Value, at: &str, to: Value) -> Value {
        let (parent, key) = at.rsplit_once('/').unwrap();
        v.pointer_mut(parent).unwrap()[key] = to;
        v
    }

    #[test]
    fn every_type_of_the_schema_exists() {
        let s = schema();
        for f in s
            .kinds
            .values()
            .flat_map(|k| &k.1)
            .chain(s.shapes.values().flatten())
        {
            let ty = f.ty.trim_start_matches('[').trim_end_matches(']');
            let plain = [
                "any", "str", "bool", "int", "port", "portname", "intstr", "cron", "qty", "strs",
                "labels", "qtys", "b64",
            ];
            assert!(
                ty.starts_with('=') || plain.contains(&ty) || s.shapes.contains_key(ty),
                "{}:{}",
                f.name,
                f.ty
            );
        }
        for kind in crate::livecheck::APPLY_KINDS {
            assert!(s.kinds.contains_key(kind), "{kind}");
        }
    }

    #[test]
    fn right_objects_have_nothing_to_say() {
        assert_eq!(wrong(&[pod(), deployment()]), Vec::<String>::new());
        let unknown = json!({"apiVersion": "example.com/v1", "kind": "Bakery", "metadata": {"name": "b"}, "spec": {"x": 1}});
        assert_eq!(wrong(&[unknown]), Vec::<String>::new());
    }

    #[test]
    fn what_the_api_server_refuses_is_said_with_its_path() {
        for (object, what) in [
            (set(pod(), "/spec/containers/0/prots", json!([])), "unknown field `spec.containers[0].prots` (did you mean `ports`?)"),
            (set(pod(), "/spec/containers/0/ports/0/containerPort", json!("80")), "`spec.containers[0].ports[0].containerPort`: expected a port number, found the text \"80\""),
            (set(pod(), "/spec/containers/0/env", json!([{"name": "PORT", "value": 8080}])), "`spec.containers[0].env[0].value`: expected text, found the number 8080 (write it in quotes: \"8080\")"),
            (set(pod(), "/spec/containers", json!({"name": "a"})), "expected a list"),
            (set(pod(), "/spec/containers", json!([])), "`spec.containers` is missing"),
            (set(pod(), "/metadata/name", json!("Menu")), "is not a name"),
            (set(pod(), "/metadata/labels", json!({"app": "a b"})), "is not a label value"),
            (set(pod(), "/kind", json!("Pood")), "did you mean \"Pod\"?"),
            (set(deployment(), "/apiVersion", json!("v1")), "no matches for kind \"Deployment\" in version \"v1\""),
            (set(deployment(), "/spec/selector/matchLabels", json!({"app": "web"})), "`spec.selector` does not match the template's labels"),
            (set(deployment(), "/spec/strategy", json!({"rollingUpdate": {"maxSurge": 0, "maxUnavailable": 0}})), "cannot both be 0"),
            (set(pod(), "/spec/containers/0/resources", json!({"requests": {"memory": "1Gi"}, "limits": {"memory": "512Mi"}})), "1Gi is more than the limit, 512Mi"),
            (set(pod(), "/spec/containers/0/resources", json!({"limits": {"memory": "100Mb"}})), "expected a quantity"),
            (set(pod(), "/spec/containers/0/volumeMounts", json!([{"name": "data", "mountPath": "/data"}])), "is not one of the Pod's `volumes`"),
            (set(pod(), "/spec/containers/0/livenessProbe", json!({"periodSeconds": 5})), "needs one way to check"),
            (json!({"apiVersion": "v1", "kind": "Secret", "metadata": {"name": "s"}, "data": {"p": "not base64!"}}), "is not base64"),
            (json!({"kind": "Pod"}), "`apiVersion` is missing"),
        ] {
            let f = read_all(std::slice::from_ref(&object));
            assert!(f.0.iter().any(|f| f.what.contains(what) && f.refused), "{what}: {f:?}");
            assert!(f.text().ends_with("Kubernetes would refuse them."));
        }
    }

    #[test]
    fn a_job_says_its_restart_policy() {
        let mut job = json!({"apiVersion": "batch/v1", "kind": "Job", "metadata": {"name": "j"}, "spec": {"template": {"spec": pod()["spec"]}}});
        assert!(wrong(&[job.clone()])[0].contains("needs `OnFailure` or `Never`"));
        job["spec"]["template"]["spec"]["restartPolicy"] = json!("Never");
        assert!(wrong(&[job]).is_empty());
    }

    #[test]
    fn references_are_read_when_the_other_half_is_there() {
        let service = |sel: &str, port: Value| {
            json!({"apiVersion": "v1", "kind": "Service", "metadata": {"name": "menu"},
            "spec": {"selector": {"app": sel}, "ports": [{"port": 80, "targetPort": port}]}})
        };
        assert!(wrong(&[service("web", json!(80))]).is_empty());
        assert!(wrong(&[service("menu", json!("http")), deployment()]).is_empty());
        let f = read_all(&[service("web", json!(80)), deployment()]);
        assert!(
            f.0[0]
                .what
                .contains("selects no Pod: Deployment/menu has `app: menu`"),
            "{f:?}"
        );
        assert!(!f.0[0].refused && f.text().contains("would not work together"));
        assert!(
            wrong(&[service("menu", json!("web")), deployment()])[0].contains("is named \"web\"")
        );

        let with_env = set(
            pod(),
            "/spec/containers/0/env",
            json!([{"name": "T", "valueFrom": {"configMapKeyRef": {"name": "conf", "key": "theme"}}}]),
        );
        let conf = |name: &str| json!({"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": name}, "data": {"mode": "x"}});
        assert!(wrong(std::slice::from_ref(&with_env)).is_empty());
        assert!(wrong(&[with_env.clone(), conf("other")])[0]
            .contains("there is no ConfigMap \"conf\" here, only \"other\""));
        assert!(wrong(&[with_env, conf("conf")])[0].contains("has no key `theme` (it has `mode`)"));

        let ingress = |port: i64| {
            json!({"apiVersion": "networking.k8s.io/v1", "kind": "Ingress", "metadata": {"name": "i"},
            "spec": {"rules": [{"http": {"paths": [{"path": "/", "pathType": "Prefix", "backend": {"service": {"name": "menu", "port": {"number": port}}}}]}}]}})
        };
        assert!(wrong(&[ingress(80), service("menu", json!(80))]).is_empty());
        assert!(wrong(&[ingress(81), service("menu", json!(80))])[0].contains("has no port 81"));
        assert!(wrong(&[pod(), pod()])[0].contains("two objects"));
    }

    #[test]
    fn the_text_is_read_as_kubectl_reads_it() {
        assert_eq!(
            as_kubectl_reads(
                "a: on # x\nb: \"on\"\nc: |\n  d: no\ne:\n  - no\nf: 0644\ng: 0\nh: go on\n"
            ),
            "a: true # x\nb: \"on\"\nc: |\n  d: no\ne:\n  - false\nf: 420\ng: 0\nh: go on\n"
        );
    }

    #[test]
    fn quantities_compare_across_units() {
        let q = |s: &str| quantity(&json!(s));
        assert_eq!(q("250m"), Some(0.25));
        assert!(q("1Gi") > q("1G") && q("64Mi") < q("0.1Gi"));
        assert_eq!((q("100Mb"), q(""), q("x")), (None, None, None));
    }
}
