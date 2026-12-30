const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const grammar = JSON.parse(fs.readFileSync(path.join(__dirname, "../syntaxes/fscript.tmLanguage.json"), "utf8"));
const declarations = grammar.repository.declarations.patterns;
const prefix = declarations.find(pattern => pattern.name === "keyword.control.fscript");
const binding = declarations.find(pattern => pattern.name === "meta.let.binding.fscript");
const typePatterns = grammar.repository.types.patterns;

test("TextMate highlights typeof and nameof as keywords", () => {
  const keywordPatterns = grammar.repository.keywords.patterns
    .filter(pattern => pattern.name === prefix.name);
  const keywords = new RegExp(keywordPatterns.map(pattern => pattern.match).join("|"), "gu");
  const source = "[<export>] let text = nameof value\nlet kind = typeof int";

  assert.ok(grammar.patterns.some(pattern => pattern.include === "#keywords"));
  assert.deepEqual(source.match(keywords), ["let", "nameof", "let", "typeof"]);
  assert.equal('let use = 42'.match(keywords).includes('use'), false);
  assert.equal("typeofValue nameof_value mytypeof typeof' nameof' énameof typeofé".match(keywords), null);
});

test('TextMate highlights numeric annotations without matching identifier substrings', () => {
  const expression = typePatterns.find(pattern => pattern.name === 'storage.type.fscript').match;
  assert.deepEqual('let add (x: numeric) (y: numeric) : numeric = x + y'.match(new RegExp(expression, 'g')),
    ['numeric', 'numeric', 'numeric']);
  assert.equal(new RegExp(expression).test('numericValue numeric_value nonnumeric'), false);
  assert.equal('int float string bool unit list option map'.match(new RegExp(expression, 'g')).length, 8);
});

test('TextMate recognizes postfix map keys rather than generic map syntax', () => {
  const map = typePatterns.find(pattern => pattern.name === 'meta.type.map.fscript');
  const begin = new RegExp(map.begin);
  assert.equal(begin.test('string map[int]'), true);
  assert.equal(begin.test('int map[Priority]'), true);
  assert.equal(begin.test('map<int, string>'), false);
  assert.equal(map.end, '\\]');
});

test("TextMate recognizes range type arguments without capturing comparisons", () => {
  const application = typePatterns.find(pattern => pattern.name === "meta.type.arguments.fscript");
  const opening = new RegExp(application.begin, "u");
  for (const source of ["Int.tryConvert<0..15> n", "Int.convert< -128 .. 127 > n"]) {
    assert.equal(opening.test(source), true, source);
  }
  assert.equal(opening.test("x<10 && y>3"), false);
  assert.equal(opening.test("x<10>3"), false);
  assert.ok(application.patterns.some(pattern => pattern.include === "#numbers"));
});

test("TextMate highlights generic parameters, applications and postfix task types", () => {
  const parameter = typePatterns.find(pattern => pattern.name === "entity.name.type.parameter.fscript");
  const parameters = new RegExp(parameter.match, "gu");
  const source = "let copy<'item> (items: 'item list) = items'";
  assert.deepEqual([...source.matchAll(parameters)].map(match => match[0]), ["'item", "'item"]);

  const application = typePatterns.find(pattern => pattern.name === "meta.type.arguments.fscript");
  const opening = new RegExp(application.begin, "gu");
  assert.equal([..."Box<Box<int list>>".matchAll(opening)].length, 2);
  assert.equal([..."copy<int> [42]".matchAll(opening)].length, 1);
  assert.equal([..."copy<(int -> int)> fn".matchAll(opening)].length, 1);
  assert.equal([..."left < right && a>b".matchAll(opening)].length, 0);
  assert.equal([..."left<right".matchAll(opening)].length, 0);
  assert.equal(new RegExp(application.end).exec("int -> int>")[0], ">");
  const builtIn = typePatterns.find(pattern => pattern.name === "storage.type.fscript");
  assert.deepEqual("int task".match(new RegExp(builtIn.match, "g")), ["int", "task"]);
});

test("TextMate classifies the export attribute for values, functions and recursive groups", () => {
  for (const source of ["[<export>] let value = 42", "[<export>] let run x = x", "[<export>] let rec run x = run x", "[<export([Dispatch; Cache Never])>]\nlet run x = x", "  [<export([Default])>]\nlet export = 42"]) {
    const match = new RegExp(prefix.match).exec(source);
    assert.ok(match, source);
    assert.equal(match[0], "export");
  }
});

test("TextMate preserves export binding, parameter, field and expression identifiers", () => {
  for (const source of ["let export = 42", "let id export = export", "export", "record.export", "let exporting = 1", "export\nlet value = 42"]) {
    assert.equal(new RegExp(prefix.match).test(source), false, source);
  }
  const match = new RegExp(binding.match).exec("[<export>] let export = 42");
  assert.equal(match[3], "export");
  assert.equal(binding.captures[3].name, "entity.name.function.fscript");
  assert.equal(grammar.repository.attributes, undefined);
  assert.equal(grammar.patterns.some(pattern => pattern.include === "#attributes"), false);
});

test("integer highlighting respects separators, ranges and identifier boundaries", () => {
  const tokens = text => grammar.repository.numbers.patterns.flatMap(({match}) =>
    [...text.matchAll(new RegExp(match, "gu"))].map(m => m[0]));
  assert.deepEqual(tokens("1_000_000 12_34_56 -$fF_Ff [$A..1_2]"), ["1_000_000", "12_34_56", "$fF_Ff", "$A", "1_2"]);
  assert.deepEqual(tokens("1__000 1000_ $_FFFF $1G $f__f 1_0.0 1.0_0 name42 12abc _42 $"), []);
  assert.deepEqual(tokens("2.5"), ["2.5"]);
  const [string] = grammar.repository.strings.patterns;
  assert.ok(new RegExp(string.begin).test('$"{1_0 + $FF}"'));
  const interpolation = string.patterns.find(p => p.name === "meta.interpolation.fscript");
  assert.ok(new RegExp(interpolation.begin).test("{"));
  assert.deepEqual(interpolation.patterns, [{include: "$self"}]);
  assert.deepEqual(tokens("{1_0 + $FF}"), ["1_0", "$FF"]);
});

test("single-case parameter scopes stay inside function and lambda headers", () => {
  const rule = declarations.find(p => p.name === "meta.union.parameters.fscript");
  const header = new RegExp(rule.match, "u");
  const payload = rule.captures[5].patterns[0];
  const bindings = source => [...(header.exec(source)?.[5] ?? "").matchAll(new RegExp(payload.match, "gu"))]
    .map(m => m.slice(1));
  assert.deepEqual(bindings("let double (Distance x) = Distance (x * 2.0)"), [["Distance", "x"]]);
  assert.deepEqual(bindings("let unwrap = fun (Distance x) -> x"), [["Distance", "x"]]);
  assert.deepEqual(bindings("let rec add (D x) (D y) : D = D (x+y)"), [["D", "x"], ["D", "y"]]);
  assert.deepEqual(bindings("let f (x: float) = consume (Distance x)"), []);
  assert.deepEqual(bindings("match v with | (Distance x) -> x"), []);
  assert.equal(payload.captures[1].name, "entity.name.type.variant.fscript");
  assert.equal(payload.captures[2].name, "variable.parameter.fscript");
});

test("private modifiers preserve binding, type and union payload scopes", () => {
  const type = declarations.find(pattern => pattern.name === "meta.type.declaration.fscript");
  const union = declarations.find(pattern => pattern.name === "meta.union.parameters.fscript");
  for (const [rule, source, name] of [
    [binding, "let private answer = 42", "answer"],
    [binding, "let rec private count n = n", "count"],
    [type, "type private Status = | Active", "Status"],
    [type, "type rec private Node = { Next: Node option }", "Node"],
    [union, "let private unwrap (Distance x) = x", "unwrap"]
  ]) {
    const match = new RegExp(rule.match, "u").exec(source);
    assert.equal(match[2].trim().split(/\s+/).at(-1), "private");
    assert.equal(rule.captures[2].name, "keyword.control.fscript");
    assert.equal(match[3], name);
  }
  const keywords = grammar.repository.keywords.patterns.find(p => p.match.includes("private"));
  assert.deepEqual("private Age: int".match(new RegExp(keywords.match, "g")), ["private"]);
  assert.equal(new RegExp(binding.match).exec("let privateValue = 1")[3], "privateValue");
});

test("this is contextual in extension receivers", () => {
  const pattern = declarations.find(p => p.name === "meta.extension.receiver.fscript");
  const receiver = new RegExp(pattern.match, "u");
  assert.deepEqual(receiver.exec("let private scale (this Distance x) k = x * k").slice(3),
    ["scale", "this", "Distance", "x"]);
  assert.deepEqual(receiver.exec("let read (this item: Item) = item.value").slice(3),
    ["read", "this", undefined, "item"]);
  assert.equal(pattern.captures["4"].name, "keyword.control.fscript");
  for (const text of ["let this = 1", "let f (this: int) = this", "fun (this x: int) -> x"])
    assert.equal(receiver.test(text), false);
});

test('manifest completions suggest unused settings from the current section', () => {
  const {manifestCompletions} = require('../config-selection');
  const entries = manifestCompletions('[runtime]\npermissions = []\nex\n[compile]\naot = true', 2);
  assert.ok(entries.some(item => item.insertText === 'extern-assemblies = ["Provider.dll"]'));
  assert.ok(entries.every(item => !['permissions','backend','extern-projects'].includes(item.label)));
  assert.deepEqual(manifestCompletions('[[runtime.packages]]\nname="Example"\n', 2).map(item=>item.label), ['version','mode']);
  const build = manifestCompletions('[compile]\n\naot = true', 1);
  assert.ok(build.some(item => item.insertText === 'backend = "dotnet"'));
  assert.ok(!build.some(item => item.label === 'aot'));
  assert.deepEqual(manifestCompletions('[runtime]\n# comment', 1), []);
});

test('CLR imports highlight both schemes without treating list cons as an import', () => {
  const pattern = grammar.repository.imports.patterns[0];
  const re = new RegExp(pattern.match, 'u');
  assert.deepEqual(re.exec('import dotnet::System.IO as IO').slice(1), ['import','dotnet','::','System.IO','as','IO']);
  assert.deepEqual(re.exec('import nuget::NodaTime as Time').slice(1), ['import','nuget','::','NodaTime','as','Time']);
  for (const text of ['let values = dotnet :: xs', 'import "nuget.fss" as Lib', '// import nuget::Foo as X'])
    assert.equal(re.test(text), false);
  assert.equal(pattern.captures[6].name, 'entity.name.namespace.fscript');
  const {manifestCompletions} = require('../config-selection');
  const entries = manifestCompletions('[[runtime.packages]]\n', 1);
  assert.ok(entries.some(item => item.insertText === 'mode = "library"'));
});

test('bitwise operators stay whole alongside logical operators and named arguments', () => {
  const pattern = grammar.repository.operators.patterns[0];
  const operators = new RegExp(pattern.match, 'gu');
  assert.deepEqual('a ||| b &&& ~c ^^^ d'.match(operators), ['|||', '&&&', '~', '^^^']);
  assert.deepEqual('scale 3 4 (factor: 5)\n          (offset: 10)'.match(operators), [':', ':']);
  assert.deepEqual('a || b && c |> run (flag: true)'.match(operators), ['||', '&&', '|>', ':']);
});

test('TextMate highlights each parenthesized label and leaves list cons alone', () => {
  const pattern = grammar.repository.variables.patterns.find(p => p.captures?.[1]?.name === 'variable.parameter.fscript');
  const labels = source => Array.from(source.matchAll(new RegExp(pattern.match, 'gu')), m => m[1]);
  assert.deepEqual(labels('scale 3 4 (factor: 5) (offset: 10)'), ['factor', 'offset']);
  assert.deepEqual(labels('greet\n    (prefix: "Bonjour")\n    (name: "Ada")'), ['prefix', 'name']);
  assert.deepEqual(labels('f (head :: tail) (x, y)'), []);
});

test("recursive type continuations are distinct from recursive function bindings", () => {
  const rule = declarations.find(pattern => pattern.name === "meta.type.continuation.fscript");
  const continuation = new RegExp(rule.match, "u");
  assert.equal(continuation.exec("and Args = { Items: Expr list }")[2], "Args");
  assert.equal(continuation.exec("and Branch<'a> = { Child: Tree<'a> }")[2], "Branch");
  assert.equal(rule.captures[2].name, "entity.name.type.fscript");
  assert.equal(continuation.test("and odd n = even (n - 1)"), false);
});
