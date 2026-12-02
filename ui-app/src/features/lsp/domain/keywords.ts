/* ═════════ feature `lsp` — as palavras-chave de cada linguagem, para o completion sem servidor ═════════
   Um ficheiro novo (o de um exercício do Learning Track, um rascunho) não tem palavras para sugerir: sem
   servidor de linguagem, a lista ficava vazia. Estas entram depois das palavras dos ficheiros abertos, e só
   as palavras-chave e os nomes de sempre da biblioteca (o `println!`, o `fmt.Println`, o `len`). Pelo `id`
   do registo de linguagens. PURO. */

const W = (s: string): readonly string[] => s.trim().split(/\s+/);

const C_LIKE = "break case const continue default do else enum for goto if return sizeof static struct switch typedef union unsigned void volatile while";

const BASE: Record<string, readonly string[]> = {
  rust: W(`as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while
    Option Some None Result Ok Err Vec String Box Rc Arc RefCell HashMap HashSet BTreeMap VecDeque
    println! print! eprintln! format! vec! panic! assert! assert_eq! assert_ne! todo! unimplemented! unreachable! dbg! write! writeln!
    clone unwrap expect iter into_iter collect map filter len push to_string as_str is_empty`),
  go: W(`break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var
    true false nil iota bool byte rune string int int64 float64 error any
    append cap clear close copy delete len make max min new panic print println recover
    fmt.Println fmt.Printf fmt.Sprintf fmt.Errorf errors.New strings.Builder`),
  python: W(`False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case
    print len range enumerate zip map filter sorted reversed sum min max abs isinstance list dict set tuple str int float bool open super self __init__ __name__ __main__`),
  typescript: W(`abstract any as async await boolean break case catch class const constructor continue debugger declare default delete do else enum export extends false finally for from function if implements import in instanceof interface keyof let module namespace never new null number object private protected public readonly return satisfies static string super switch this throw true try type typeof undefined unknown var void while yield
    console.log Promise Array Map Set Record Partial JSON.stringify JSON.parse`),
  javascript: W(`async await break case catch class const continue debugger default delete do else export extends false finally for from function if import in instanceof let new null return static super switch this throw true try typeof undefined var void while yield
    console.log Promise Array Map Set JSON.stringify JSON.parse require module.exports`),
  java: W(`abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public record return short static super switch synchronized this throw throws try var void volatile while yield true false null
    String System.out.println List ArrayList Map HashMap Optional Stream`),
  kotlin: W(`as break class continue do else false for fun if in interface is null object package return super this throw true try typealias val var when while by companion data enum init lateinit open override private protected public sealed suspend
    println listOf mutableListOf mapOf mutableMapOf setOf String Int Long Double Boolean Unit`),
  csharp: W(`abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly record ref return sealed short sizeof static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while async await
    Console.WriteLine List Dictionary Task`),
  cpp: W(`${C_LIKE} alignas auto bool catch char class constexpr decltype delete double explicit export extern false float friend inline int long mutable namespace new noexcept nullptr operator override private protected public short signed template this throw true try typename using virtual
    std::cout std::endl std::string std::vector std::map std::unique_ptr std::make_unique include`),
  c: W(`${C_LIKE} auto char double extern float inline int long register restrict short signed
    printf scanf malloc free sizeof NULL include`),
  swift: W(`associatedtype class deinit enum extension func import init inout internal let open operator private protocol public static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while as catch false is nil rethrows self Self super throw throws true try async await actor
    print String Int Double Bool Array Dictionary Optional`),
  sql: W(`SELECT FROM WHERE INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE DROP ALTER INDEX VIEW PRIMARY KEY FOREIGN REFERENCES NOT NULL UNIQUE DEFAULT JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER HAVING LIMIT OFFSET DISTINCT AS AND OR IN BETWEEN LIKE IS EXISTS UNION ALL CASE WHEN THEN ELSE END COUNT SUM AVG MIN MAX INTEGER TEXT REAL BLOB`),
  shellscript: W(`if then else elif fi for while until do done case esac function in return local export readonly echo printf read set shift exit`),
};
export const KEYWORDS: Readonly<Record<string, readonly string[]>> = { ...BASE, typescriptreact: BASE.typescript, javascriptreact: BASE.javascript };

/** As palavras-chave de `lang` (o `id` do registo); nenhuma para uma linguagem que não está aqui. */
export const keywordsOf = (lang: string | null): readonly string[] => (lang ? (KEYWORDS[lang] ?? []) : []);
