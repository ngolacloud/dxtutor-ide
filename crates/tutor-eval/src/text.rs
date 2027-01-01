//! What running, measuring and grading code says to the person (ADR-0023): one text per situation, English and Portuguese.

tutor_text::texts! {
    no_capture() { en: "could not create the file that keeps the output", pt: "não consegui criar o ficheiro que guarda a saída" }
    not_started_build(program) { en: "could not start `{program} build`", pt: "falha a lançar `{program} build`" }
    not_started_run(program) { en: "could not start `{program} run`", pt: "falha a lançar `{program} run`" }
    not_started_exec(program) { en: "could not start `{program} exec`", pt: "falha a lançar `{program} exec`" }
    not_started_rm(program) { en: "could not start `{program} rm`", pt: "falha a lançar `{program} rm`" }
    build_failed(err, out) { en: "the build failed:\n{err}{out}", pt: "build falhou:\n{err}{out}" }
    session_not_started(why) { en: "the session did not start:\n{why}", pt: "arranque da sessão falhou:\n{why}" }
    session_not_stopped(why) { en: "the session did not stop:\n{why}", pt: "paragem da sessão falhou:\n{why}" }
    no_temp_folder() { en: "could not create a temporary folder", pt: "não consegui criar uma pasta temporária" }
    no_probe(phase) { en: "phase {phase} has no complexity probe", pt: "fase {phase} não tem sonda de complexidade" }
    not_compiled() { en: "it did not compile", pt: "não compilou (erro de compilação)" }
    go_probe_failed(out, err) {
        en: "the Go probe ended with an error (a timeout or an endless loop?):\n{out}\n{err}",
        pt: "a sonda Go terminou com erro (possível timeout/ciclo infinito):\n{out}\n{err}",
    }
    go_build_run() { en: "could not run `go build` for the diagnostics", pt: "correr `go build` para diagnósticos" }
    go_vet_run() { en: "could not run `go vet` for the diagnostics", pt: "correr `go vet` para diagnósticos" }
    js_harness() { en: "could not load the JavaScript test harness", pt: "carregar o arnês de testes JS" }
    code_not_loaded(why) { en: "your code did not load:\n{why}", pt: "erro ao carregar o código do aluno:\n{why}" }
    not_loaded() { en: "it did not load (a syntax or run-time error)", pt: "não carregou (erro de sintaxe/execução)" }
    tests_error(why) { en: "the tests of the phase stopped with an error:\n{why}", pt: "erro ao correr os testes da fase:\n{why}" }
    tests_not_run() { en: "the tests of the phase did not run", pt: "os testes da fase não correram" }
    js_probe_timeout(secs, why) {
        en: "the JavaScript probe took more than {secs}s (an endless loop?): {why}",
        pt: "a sonda JS excedeu o tempo limite ({secs}s) — possível ciclo infinito: {why}",
    }
    js_error() { en: "JavaScript error", pt: "erro de JavaScript" }
    compile_timeout(secs) { en: "the compilation took more than {secs}s", pt: "a compilação excedeu o tempo limite ({secs}s)" }
    measured_run(path) { en: "could not run the measured program in {path}", pt: "correr o binário medido em {path}" }
    measured_start() { en: "could not start the measured program", pt: "arrancar o binário medido" }
    code_not_written() { en: "could not write the code to compile", pt: "escrever o código-fonte do pipeline" }
    no_llvm_ir(why) { en: "LLVM IR not available: {why}\n", pt: "LLVM-IR indisponível: {why}\n" }
    no_assembly(why) { en: "Assembly not available: {why}\n", pt: "Assembly indisponível: {why}\n" }
    no_mir() {
        en: "MIR is not available in this toolchain (it usually needs the nightly channel: `rustc +nightly --emit=mir`).\n",
        pt: "MIR não disponível nesta toolchain (normalmente requer o canal nightly: `rustc +nightly --emit=mir`).\n",
    }
    no_objdump() { en: "Disassembly not available: `objdump` is not on the PATH.\n", pt: "Desmontagem indisponível: `objdump` não está no PATH.\n" }
    disassembly_failed(why) { en: "The disassembly failed: {why}\n", pt: "Desmontagem falhou: {why}\n" }
    rustc_failed(kind, why) { en: "rustc --emit={kind} failed:\n{why}", pt: "rustc --emit={kind} falhou:\n{why}" }
    objdump_failed(why) { en: "objdump failed:\n{why}", pt: "objdump falhou:\n{why}" }
    loose_file() { en: "A file on its own: checked alone with rustc.", pt: "Ficheiro solto — verificado standalone com rustc." }
    probe_compile_timeout(secs) { en: "the compilation of the probe took more than {secs}s", pt: "a compilação da sonda excedeu o tempo limite ({secs}s)" }
    probe_timeout(secs) {
        en: "the probe took more than {secs}s (an endless loop?) and was stopped",
        pt: "a sonda excedeu o tempo limite ({secs}s) — possível ciclo infinito; foi terminada",
    }
    probe_failed(why) {
        en: "the probe ended with an error (over a resource limit?):\n{why}",
        pt: "a sonda terminou com erro (possível limite de recursos excedido):\n{why}",
    }
    over_memory(mb) { en: "\nit went over the memory limit ({mb} MiB) and was stopped", pt: "\nexcedeu o limite de memória ({mb} MiB) — foi terminado" }
    traced_run(path) { en: "could not run the traced program in {path}", pt: "correr o binário instrumentado em {path}" }
    student_code() { en: "could not write your code to the temporary folder", pt: "escrever o código do aluno" }
    trace_harness() { en: "could not write the tracing harness", pt: "escrever o harness de traçado" }
    trace_run() { en: "could not run the tracing harness with python3", pt: "correr o harness de traçado com python3" }
    checks_passed() { en: "every check passed", pt: "verificações passaram" }
    checks_failed(failed, total) { en: "{failed} of {total} checks failed", pt: "{failed} de {total} verificações falharam" }
    pull_wait() { en: "could not follow the download of the image", pt: "sondar o pull da imagem" }
    not_started_engine(engine, path) { en: "could not start `{engine} run` ({path})", pt: "arrancar `{engine} run` ({path})" }
    container_wait() { en: "could not follow the container", pt: "sondar o processo do container" }
    container_time_limit(secs, name) {
        en: "[dxtutor] it took more than {secs}s: container {name} was stopped",
        pt: "[dxtutor] excedeu o tempo limite ({secs}s) — container {name} abatido",
    }
    python_run() { en: "could not run `python3` on this machine", pt: "correr `python3` (host)" }
    time_limit(secs) { en: "it took more than {secs}s", pt: "excedeu o tempo limite ({secs}s)" }
    go_test_run() { en: "could not run `go test`", pt: "correr `go test`" }
    go_mod_written(name) { en: "could not write go.mod ({name})", pt: "escrever go.mod ({name})" }
    tests_counted(passed, failed) { en: "{passed} passed, {failed} failed", pt: "{passed} passaram, {failed} falharam" }
    no_test_ran() { en: "no test ran", pt: "nenhum teste correu" }
    tests_passed() { en: "the tests passed", pt: "testes passaram" }
    tests_failed() { en: "the tests failed", pt: "testes falharam" }
    results_unread(why) { en: "could not read the results of the tests: {why}", pt: "ler os resultados dos testes: {why}" }
    results_bad() { en: "the results of the JavaScript tests are not valid", pt: "desserializar os resultados dos testes JS" }
    js_probe_load() { en: "could not load the JavaScript probe", pt: "carregar o programa da sonda JS" }
    probe_input(size) { en: "could not make an input of size {size}", pt: "gerar entrada de tamanho {size}" }
    js_runtime() { en: "could not create the QuickJS runtime", pt: "criar o Runtime QuickJS" }
    js_context() { en: "could not create the QuickJS context", pt: "criar o Context QuickJS" }
    compile_run() { en: "could not compile your program", pt: "compilar o programa do aluno" }
    time_limit_killed(out, secs) { en: "{out}\nit took more than {secs}s and was stopped", pt: "{out}\nexcedeu o tempo limite ({secs}s) — foi terminado" }
    rustc_time(secs) { en: "`rustc` took more than {secs}s", pt: "`rustc` excedeu o tempo limite ({secs}s)" }
    not_read(path) { en: "could not read {path}", pt: "ler {path}" }
    objdump_time() { en: "`objdump` took too long", pt: "`objdump` excedeu o tempo limite" }
    lines_cut(max) { en: "\n… ({max} lines; truncated)", pt: "\n… ({max} linhas; truncated)" }
    probe_run(path) { en: "could not run the probe in {path}", pt: "correr a sonda em {path}" }
    check_time(secs) { en: "`cargo check` took more than {secs}s", pt: "o `cargo check` excedeu o tempo limite ({secs}s)" }
    sandbox_start() { en: "could not start the program in the sandbox", pt: "arrancar subprocesso do sandbox" }
    sandbox_wait() { en: "could not follow the program", pt: "sondar o subprocesso" }
    traced_compile() { en: "could not compile the traced program", pt: "compilar o programa instrumentado" }
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_text_is_in_both_languages() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
