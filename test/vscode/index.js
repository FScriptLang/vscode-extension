// Runs inside a real VS Code Extension Development Host.
const assert = require('node:assert/strict');
const vscode = require('vscode');

exports.run = async function run() {
  const folder = vscode.workspace.workspaceFolders[0];
  const cliPath = vscode.workspace.getConfiguration('fscript',folder.uri).get('cli.path');
  assert.ok(cliPath.endsWith('fscript.dll'),'Smoke test must use the configured local CLI');
  const capabilities = require('node:child_process').execFileSync('dotnet',[cliPath,'--debug-capabilities'],{encoding:'utf8'});
  assert.equal(JSON.parse(capabilities).protocolVersion,1);
  const program = vscode.Uri.joinPath(folder.uri,'main.fss');
  const document = await vscode.workspace.openTextDocument(program);
  await vscode.window.showTextDocument(document);
  const extension = vscode.extensions.getExtension('MagnusOpera.fscript');
  assert.ok(extension,'Development extension must be installed');
  await extension.activate();
  // Reproduce an umbrella workspace with two sibling manifests in a real language client.
  const fs = require('node:fs');
  const path = require('node:path');
  const repo = path.resolve(process.env.FSCRIPT_SOURCE || path.join(__dirname, '../../.build/fscript'));
  const provider = path.join(repo, 'tests/FScript.Cli.Tests.Fixtures.Valid/bin/Release/net11.0/FScript.Cli.Tests.Fixtures.Valid.dll');
  assert.ok(fs.existsSync(provider), 'Build the real provider fixture before the smoke test');
  const ffiDirectory = path.join(folder.uri.fsPath, 'numerics/examples');
  const plainDirectory = path.join(folder.uri.fsPath, 'other/examples');
  fs.mkdirSync(ffiDirectory, {recursive:true});
  fs.mkdirSync(plainDirectory, {recursive:true});
  const manifest = path.join(ffiDirectory, 'fscript.toml');
  const manifestText = `[runtime]\npermissions = ["Native"]\nextern-assemblies = ['${provider.replaceAll('\\','/')}']\n`;
  fs.writeFileSync(path.join(folder.uri.fsPath, 'provider-registration.requested'), '');
  fs.writeFileSync(manifest, manifestText);
  fs.writeFileSync(path.join(plainDirectory, 'fscript.toml'), '[runtime]\n');
  const validSource = 'let node = Ext.node 3\nlet value = node.Value\nvalue\n';
  const typedUri = vscode.Uri.file(path.join(ffiDirectory, 'main.fss'));
  const plainUri = vscode.Uri.file(path.join(plainDirectory, 'main.fss'));
  fs.writeFileSync(typedUri.fsPath, validSource);
  fs.writeFileSync(plainUri.fsPath, 'Ext.node 3\n');
  const typedDocument = await vscode.workspace.openTextDocument(typedUri);
  await vscode.window.showTextDocument(typedDocument,{preview:false});
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(plainUri),{preview:false});
  async function until(check, label) {
    const deadline = Date.now()+30000;
    while(Date.now()<deadline) {
      if(await check()) return;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw new Error(`Timed out: ${label}; state: ${JSON.stringify({language:typedDocument.languageId,closed:typedDocument.isClosed,uri:typedUri.toString(),folder:folder.uri.toString(),candidates:(await vscode.workspace.findFiles('**/fscript.toml')).map(u=>u.toString()),enabled:vscode.workspace.getConfiguration('fscript',folder.uri).get('lsp.enabled'),server:vscode.workspace.getConfiguration('fscript',folder.uri).get('server.path'),diagnostics:vscode.languages.getDiagnostics().map(([u,d])=>[u.toString(),d])})}`);
  }
  const rangeUri = vscode.Uri.joinPath(folder.uri,'bounded.fss');
  fs.writeFileSync(rangeUri.fsPath,'type byte = 0..255\nlet offset: byte = 42\nlet brighter = offset + 1\nInt.tryConvert<0..15> brighter\n');
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(rangeUri), {preview:false});
  await until(async () => {
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', rangeUri, new vscode.Position(2,6));
    return (hovers || []).some(hover => hover.contents.some(content => (typeof content === 'string' ? content : content.value || '').includes('byte')));
  }, 'bounded arithmetic preserves the named type in hover');
  assert.equal(vscode.languages.getDiagnostics(rangeUri).filter(d=>d.severity===vscode.DiagnosticSeverity.Error).length,0);
  const distanceUri = vscode.Uri.joinPath(folder.uri, 'distance.fss');
  const distanceSource = 'type Distance = Distance of float\nlet double (Distance x) = Distance (x * 2.0)\nlet unwrap = fun (Distance y) -> y\nunwrap (double (Distance 3.0))\n';
  fs.writeFileSync(distanceUri.fsPath, distanceSource);
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(distanceUri), {preview:false});
  for (const [line, name] of [[1, 'x'], [2, 'y']]) {
    const text = distanceSource.split('\n')[line];
    const position = new vscode.Position(line, text.lastIndexOf(name));
    await until(async () => {
      const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', distanceUri, position);
      return (hovers || []).some(hover => hover.contents.some(content => (typeof content === 'string' ? content : content.value || '').includes('float')));
    }, 'single-case union payload has type float');
    const definitions = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', distanceUri, position);
    assert.ok(definitions.some(location => location.range.start.isEqual(new vscode.Position(line, text.indexOf(name)))));
  }
  assert.equal(vscode.languages.getDiagnostics(distanceUri).filter(d => d.severity === vscode.DiagnosticSeverity.Error).length, 0);
  const metadataUri = vscode.Uri.joinPath(folder.uri,'metadata.fss');
  fs.writeFileSync(metadataUri.fsPath,'type Flag = Enabled\n[<export([Flag.Enabled])>]\nlet run context = context\n');
  const metadataDocument = await vscode.workspace.openTextDocument(metadataUri);
  await vscode.window.showTextDocument(metadataDocument,{preview:false});
  await until(async () => {
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', metadataDocument.uri, new vscode.Position(1,17));
    return (hovers || []).some(hover => hover.contents.some(content => (typeof content === 'string' ? content : content.value || '').includes('Flag')));
  }, 'released language server understands export metadata');
  assert.equal(vscode.languages.getDiagnostics(metadataDocument.uri).filter(d=>d.severity===vscode.DiagnosticSeverity.Error).length,0);
  const hoverHasInt = async () => {
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', typedUri, new vscode.Position(1,19));
    return (hovers || []).some(hover => hover.contents.some(content => (typeof content === 'string' ? content : content.value || '').includes('int')));
  };
  await until(hoverHasInt, 'nearby FFI manifest supplies field hover while a sibling script is active');
  await until(()=>vscode.languages.getDiagnostics(plainUri).some(d=>d.message.includes('Unbound variable')), 'sibling environment remains independent');
  assert.equal(vscode.languages.getDiagnostics(typedUri).filter(d=>d.severity===vscode.DiagnosticSeverity.Error).length,0);
  if (process.env.FSCRIPT_NEXT_INTEROP === '1') {
    const uri = vscode.Uri.file(path.join(ffiDirectory, 'interop.fss'));
    const source = [
      'import dotnet::System.IO as IO',
      'let read text (fallback: string = "empty") =',
      '    let reader = IO.StringReader text',
      '    let use = reader.ReadLine()',
      '    reader.Dispose()',
      '    match use with',
      '    | Some line -> line',
      '    | None -> fallback',
      'let result = read "Ada" (fallback: "unknown")',
      'let other = read (text: "test")',
      '                 (fallback: "none")',
      'let path = IO.Path.Combine (path2: "file")',
      '                           (path1: "dir")',
      '(result, other, path)',
    ];
    fs.writeFileSync(uri.fsPath, source.join('\n'));
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), {preview:false});
    const label = new vscode.Position(8, source[8].indexOf('fallback') + 1);
    await until(async () => {
      const defs = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', uri, label);
      return defs?.some(d => d.range.start.line === 1);
    }, 'named argument resolves to its parameter');
    const edits = await vscode.commands.executeCommand('vscode.executeDocumentRenameProvider', uri, label, 'missing');
    assert.deepEqual(edits.get(uri).map(edit => edit.range.start.line).sort((a,b) => a-b), [1,7,8,10]);
    const continuation = new vscode.Position(12, source[12].indexOf('path1'));
    const completions = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', uri, continuation);
    assert.ok(completions.items.some(item => item.insertText === 'path1: '));
    assert.ok(!completions.items.some(item => item.insertText === 'path2: '));
    const signature = await vscode.commands.executeCommand('vscode.executeSignatureHelpProvider', uri, new vscode.Position(12, source[12].length - 1));
    assert.ok(signature.signatures.some(item => item.label.includes('Combine')));
    assert.deepEqual(vscode.languages.getDiagnostics(uri).filter(d => d.severity === vscode.DiagnosticSeverity.Error).map(d => d.message), []);
    console.log('Real VS Code .NET reader and named parameter navigation passed.');
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(typedUri, new vscode.Range(typedDocument.positionAt(0),typedDocument.positionAt(typedDocument.getText().length)), 'let node = Ext.node "wrong"\n');
  await vscode.workspace.applyEdit(edit);
  await until(()=>vscode.languages.getDiagnostics(typedUri).some(d=>!d.message.includes('Unbound variable')), 'authoritative FFI error in unsaved buffer');
  const marker=path.join(folder.uri.fsPath,'provider-registration.executed');
  fs.rmSync(marker,{force:true});
  fs.writeFileSync(manifest,manifestText+'# saved manifest restart\n');
  await until(()=>fs.existsSync(marker),'automatic environment restarted after manifest save');
  await until(()=>vscode.languages.getDiagnostics(typedUri).some(d=>!d.message.includes('Unbound variable')), 'unsaved buffer survives process restart');
  assert.ok(typedDocument.isDirty);
  const restore=new vscode.WorkspaceEdit();
  restore.replace(typedUri,new vscode.Range(typedDocument.positionAt(0),typedDocument.positionAt(typedDocument.getText().length)),validSource);
  await vscode.workspace.applyEdit(restore);
  await until(async()=>await hoverHasInt()&&vscode.languages.getDiagnostics(typedUri).length===0,'updated unsaved buffer reanalyzed');
  await vscode.window.showTextDocument(document);
  console.log('Real VS Code automatic sibling environments, hover, diagnostics and unsaved-buffer restart passed.');
  const breakpoint = new vscode.SourceBreakpoint(new vscode.Location(program,new vscode.Position(2,4)));
  vscode.debug.addBreakpoints([breakpoint]);
  let resolveStop, rejectStop, resolveEnd;
  const stopped = new Promise((resolve,reject) => { resolveStop = resolve; rejectStop = reject; });
  const ended = new Promise(resolve => { resolveEnd = resolve; });
  const tracker = vscode.debug.registerDebugAdapterTrackerFactory('fscript',{
    createDebugAdapterTracker(session) {
      return {
        onDidSendMessage(message) {
          if (message.event === 'stopped') resolveStop({session,threadId:message.body.threadId});
          if (message.type === 'response' && message.command === 'launch' && !message.success) rejectStop(new Error(message.message));
        }
      };
    }
  });
  const termination = vscode.debug.onDidTerminateDebugSession(session => { if (session.type === 'fscript') resolveEnd(); });
  const timeout = setTimeout(() => rejectStop(new Error('Timed out waiting for real VS Code debugger stop')),30000);
  try {
    assert.equal(await vscode.commands.executeCommand('fscript.debugScript'),true);
    const {session,threadId} = await stopped;
    const stack = await session.customRequest('stackTrace',{threadId});
    assert.equal(stack.stackFrames[0].name,'calculate');
    const frameId = stack.stackFrames[0].id;
    const value = await session.customRequest('evaluate',{frameId,expression:'answer',context:'watch'});
    assert.equal(value.result,'42');
    const scopes = await session.customRequest('scopes',{frameId});
    assert.ok(scopes.scopes.some(scope => scope.name === 'Locals'));
    await session.customRequest('continue',{threadId,singleThread:true});
    await Promise.race([ended,new Promise((_,reject) => setTimeout(() => reject(new Error('Debugger did not terminate')),10000))]);
    console.log('Real VS Code FScript debugger smoke passed.');
  } finally {
    clearTimeout(timeout); tracker.dispose(); termination.dispose();
    vscode.debug.removeBreakpoints([breakpoint]);
    if (vscode.debug.activeDebugSession?.type === 'fscript') await vscode.debug.stopDebugging();
  }

  const testUri = vscode.Uri.joinPath(folder.uri, 'math_test.fss');
  const mathUri = vscode.Uri.joinPath(folder.uri, 'math.fss');
  fs.writeFileSync(mathUri.fsPath, '[<export>] let double input =\n    input * 2\n');
  fs.writeFileSync(testUri.fsPath, `import "math.fss" as Math
let rows =
    [ ("selected", 7)
      ("other", 9) ]
Test.each "arithmetic" rows (fun value -> Assert.equal 14 (Math.double value))
`);
  const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(testUri));
  editor.selection = new vscode.Selection(2, 6, 2, 6);
  await vscode.commands.executeCommand('testing.refreshTests');
  const testBreakpoint = new vscode.SourceBreakpoint(new vscode.Location(mathUri, new vscode.Position(1, 4)));
  vscode.debug.addBreakpoints([testBreakpoint]);
  let onStop, onFailure, onResult, onTestEnd;
  const testStop = new Promise((resolve, reject) => { onStop = resolve; onFailure = reject; });
  const testResult = new Promise(resolve => { onResult = resolve; });
  const testEnded = new Promise(resolve => { onTestEnd = resolve; });
  const testTermination = vscode.debug.onDidTerminateDebugSession(session => {
    if (session.configuration.testCase !== undefined) onTestEnd();
  });
  const testTracker = vscode.debug.registerDebugAdapterTrackerFactory('fscript', {
    createDebugAdapterTracker(session) {
      if (session.configuration.testCase === undefined) return;
      return {
        onDidSendMessage(message) {
          if (message.event === 'stopped') onStop({session, threadId: message.body.threadId});
          if (message.event === 'fscript/testResult') onResult(message.body);
          if (message.type === 'response' && message.command === 'launch' && !message.success) onFailure(new Error(message.message));
        }
      };
    }
  });
  const deadline = setTimeout(() => onFailure(new Error('No Test Explorer breakpoint hit')), 20000);
  let active;
  try {
    void vscode.commands.executeCommand('testing.debugAtCursor').catch(onFailure);
    const {session, threadId} = await testStop;
    active = session;
    assert.equal(session.configuration.testCase, 'arithmetic / selected');
    const stack = await session.customRequest('stackTrace', {threadId});
    assert.equal(stack.stackFrames[0].source.path, mathUri.fsPath);
    await session.customRequest('continue', {threadId});
    let resultDeadline;
    try {
      const [result] = await Promise.race([Promise.all([testResult, testEnded]), new Promise((_, reject) => {
        resultDeadline = setTimeout(() => reject(new Error('Test Explorer did not receive the debug result')), 10000);
      })]);
      assert.equal(result.passed, true);
    } finally {
      clearTimeout(resultDeadline);
    }
    console.log('Real VS Code Test Explorer selected and debugged a single data row.');
    fs.writeFileSync(process.env.FSCRIPT_VSCODE_SMOKE_RESULT, 'passed');
  } finally {
    clearTimeout(deadline);
    testTracker.dispose();
    testTermination.dispose();
    vscode.debug.removeBreakpoints([testBreakpoint]);
    if (active && vscode.debug.activeDebugSession === active) {
      // A failed smoke assertion can leave a paused session behind.
      await Promise.resolve(vscode.debug.stopDebugging(active)).catch(() => {});
    }
  }

};
