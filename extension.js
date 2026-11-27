'use strict';

/**
 * Quick Runner AntiGravity
 * Executa o arquivo selecionado no terminal integrado.
 * Só usa APIs estáveis: registerCommand, createTerminal, sendText,
 * showQuickPick, getConfiguration, env.shell.
 */

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CMD_ID = 'quickRunnerAntiGravity.run';
const CFG = 'quickRunnerAntiGravity';
const TERMINAL_NAME = 'Quick Run';
const IS_WIN = process.platform === 'win32';

/* ------------------------------------------------------------------ */
/* Shell: detecção, aspas e encadeamento                               */
/* ------------------------------------------------------------------ */

/** Retorna 'ps' (PowerShell), 'cmd' ou 'posix' (bash, zsh, sh, git-bash...). */
function detectShell() {
  if (!IS_WIN) return 'posix';
  const shell = (vscode.env.shell || '').toLowerCase();
  if (shell.includes('powershell') || shell.includes('pwsh')) return 'ps';
  if (shell.endsWith('cmd.exe') || shell.endsWith('\\cmd') || shell === 'cmd') return 'cmd';
  return 'posix'; // git-bash, wsl, etc.
}

/** Coloca um caminho/argumento entre aspas de acordo com o shell. */
function quote(value, shell) {
  const s = String(value);
  if (shell === 'cmd') return `"${s.replace(/"/g, '""')}"`;
  if (shell === 'ps') return `'${s.replace(/'/g, "''")}'`;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** Em shells POSIX no Windows (git-bash), converte C:\a\b para /c/a/b. */
function toShellPath(p, shell) {
  if (IS_WIN && shell === 'posix') {
    return p.replace(/^([a-zA-Z]):/, (_, d) => `/${d.toLowerCase()}`).replace(/\\/g, '/');
  }
  return p;
}

/** Junta passos dependentes: o próximo só roda se o anterior tiver sucesso. */
function chain(steps, shell) {
  if (shell === 'ps') {
    // PowerShell 5.1 não suporta '&&'.
    return steps.reduceRight((acc, s) => (acc ? `${s}; if ($?) { ${acc} }` : s), '');
  }
  return steps.join(' && ');
}

function cdStep(dir, shell) {
  if (shell === 'ps') return `Set-Location -LiteralPath ${quote(dir, shell)}`;
  if (shell === 'cmd') return `cd /d ${quote(dir, shell)}`;
  return `cd ${quote(toShellPath(dir, shell), shell)}`;
}

function clearStep(shell) {
  return shell === 'ps' ? 'Clear-Host' : shell === 'cmd' ? 'cls' : 'clear';
}

/** Executa um binário por caminho absoluto. */
function runBinary(exePath, shell) {
  const q = quote(shell === 'posix' ? toShellPath(exePath, shell) : exePath, shell);
  return shell === 'ps' ? `& ${q}` : q;
}

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function getConfig() {
  return vscode.workspace.getConfiguration(CFG);
}

/** Sobe as pastas procurando um arquivo (ou por predicado). */
function findUp(startDir, matcher) {
  let dir = startDir;
  for (;;) {
    try {
      const hit = fs.readdirSync(dir).find(matcher);
      if (hit) return path.join(dir, hit);
    } catch (_) { /* pasta ilegível: ignora */ }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Caminho do binário gerado em C/C++/Rust, dentro do tmp. */
function outputBinary(name) {
  const dir = path.join(os.tmpdir(), 'quick-runner-antigravity');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, IS_WIN ? `${name}.exe` : name);
}

/* ------------------------------------------------------------------ */
/* Mapa interno de linguagens                                          */
/* Cada função devolve a lista de passos (strings) a executar.         */
/* ctx: { file, dir, base, name, ext, shell, q, cfg }                  */
/* ------------------------------------------------------------------ */

const simple = (cmd) => (c) => [`${cmd} ${c.q(c.file)}`];

function pythonCmd(cfg) {
  return cfg.get('pythonCommand') || (IS_WIN ? 'python' : 'python3');
}

function compileAndRun(compiler) {
  return (c) => {
    const exe = outputBinary(c.name);
    return [
      `${compiler} ${c.q(c.file)} -o ${c.q(exe)}`,
      runBinary(exe, c.shell),
    ];
  };
}

const BUILTIN_BY_EXT = {
  '.py': (c) => [`${pythonCmd(c.cfg)} ${c.q(c.file)}`],
  '.js': simple('node'),
  '.mjs': simple('node'),
  '.cjs': simple('node'),
  '.ts': (c) => [`${c.cfg.get('typescriptRunner') || 'npx tsx'} ${c.q(c.file)}`],
  '.c': (c) => compileAndRun(c.cfg.get('cCompiler') || 'gcc')(c),
  '.cpp': (c) => compileAndRun(c.cfg.get('cppCompiler') || 'g++')(c),
  '.rs': (c) => {
    const cargo = findUp(c.dir, (f) => f === 'Cargo.toml');
    if (cargo) return [cdStep(path.dirname(cargo), c.shell), 'cargo run'];
    const exe = outputBinary(c.name);
    return [`rustc ${c.q(c.file)} -o ${c.q(exe)}`, runBinary(exe, c.shell)];
  },
  '.go': simple('go run'),
  '.java': simple('java'), // modo "source-file" (JDK 11+)
  '.cs': (c) => {
    const proj = findUp(c.dir, (f) => /\.(csproj|fsproj)$/i.test(f));
    if (proj) return [cdStep(path.dirname(proj), c.shell), 'dotnet run'];
    return [`dotnet run ${c.q(c.file)}`]; // modo file-based (requer .NET SDK 10+)
  },
  '.php': simple('php'),
  '.rb': simple('ruby'),
  '.lua': simple('lua'),
  '.pl': simple('perl'),
  '.r': simple('Rscript'),
  '.sh': simple('bash'),
  '.bash': simple('bash'),
  '.ps1': (c) => [
    IS_WIN
      ? `powershell -NoProfile -ExecutionPolicy Bypass -File ${c.q(c.file)}`
      : `pwsh -NoProfile -File ${c.q(c.file)}`,
  ],
  '.bat': (c) => windowsOnly(c, `cmd /c ${c.q(c.file)}`),
  '.cmd': (c) => windowsOnly(c, `cmd /c ${c.q(c.file)}`),
};

const BUILTIN_BY_NAME = {
  'makefile': () => ['make'],
  'gnumakefile': () => ['make'],
  'docker-compose.yml': (c) => [`docker-compose -f ${c.q(c.file)} up`],
  'docker-compose.yaml': (c) => [`docker-compose -f ${c.q(c.file)} up`],
  'compose.yml': (c) => [`docker-compose -f ${c.q(c.file)} up`],
  'compose.yaml': (c) => [`docker-compose -f ${c.q(c.file)} up`],
};

function windowsOnly(c, cmd) {
  if (!IS_WIN) throw new Error(`Arquivos ${c.ext} só podem ser executados no Windows.`);
  return [cmd];
}

/* ------------------------------------------------------------------ */
/* Overrides do usuário                                                */
/* ------------------------------------------------------------------ */

/** Chave do usuário pode ser nome de arquivo ("Makefile") ou extensão (".py"). */
function findOverride(cfg, base, ext) {
  const map = cfg.get('commands') || {};
  const lowerBase = base.toLowerCase();
  for (const [key, template] of Object.entries(map)) {
    const k = key.toLowerCase();
    if (typeof template === 'string' && template.trim() && (k === lowerBase || k === ext)) {
      return template;
    }
  }
  return null;
}

/** Substitui ${file}, ${fileDir}, ${fileBasename}, ${fileBasenameNoExt}, ${exe}. */
function applyTemplate(template, c) {
  const vars = {
    file: c.q(c.file),
    fileDir: c.q(c.dir),
    fileBasename: c.q(c.base),
    fileBasenameNoExt: c.q(c.name),
    exe: c.q(outputBinary(c.name)),
  };
  return template.replace(/\$\{(\w+)\}/g, (m, key) => (key in vars ? vars[key] : m));
}

/* ------------------------------------------------------------------ */
/* package.json: QuickPick de scripts                                  */
/* ------------------------------------------------------------------ */

async function pickNpmScript(c) {
  let scripts;
  try {
    scripts = JSON.parse(fs.readFileSync(c.file, 'utf8')).scripts || {};
  } catch (e) {
    throw new Error(`Não foi possível ler o package.json: ${e.message}`);
  }
  const items = Object.entries(scripts).map(([label, detail]) => ({ label, detail: String(detail) }));
  if (!items.length) throw new Error('Nenhum script encontrado no package.json.');

  // Scripts mais comuns primeiro.
  const priority = ['dev', 'start', 'build', 'test'];
  items.sort((a, b) => {
    const ia = priority.indexOf(a.label); const ib = priority.indexOf(b.label);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: 'Escolha o script para executar com npm run',
    matchOnDetail: true,
  });
  if (!picked) return null; // usuário cancelou
  return [cdStep(c.dir, c.shell), `npm run ${c.q(picked.label)}`];
}

/* ------------------------------------------------------------------ */
/* Terminal                                                            */
/* ------------------------------------------------------------------ */

function getTerminal(cwd, reuse) {
  if (reuse) {
    const existing = vscode.window.terminals.find(
      (t) => t.name === TERMINAL_NAME && t.exitStatus === undefined
    );
    if (existing) return existing;
  }
  return vscode.window.createTerminal({ name: TERMINAL_NAME, cwd });
}

/* ------------------------------------------------------------------ */
/* Comando principal                                                   */
/* ------------------------------------------------------------------ */

function resolveUri(arg) {
  if (arg instanceof vscode.Uri) return arg;
  const editor = vscode.window.activeTextEditor;
  return editor ? editor.document.uri : null;
}

async function run(arg) {
  const uri = resolveUri(arg);
  if (!uri || uri.scheme !== 'file') {
    vscode.window.showWarningMessage('Quick Runner: selecione um arquivo local para executar.');
    return;
  }

  const cfg = getConfig();

  // Salva o documento se estiver modificado.
  if (cfg.get('saveBeforeRun')) {
    const doc = vscode.workspace.textDocuments.find(
      (d) => d.uri.fsPath === uri.fsPath && d.isDirty
    );
    if (doc) await doc.save();
  }

  const shell = detectShell();
  const file = uri.fsPath;
  const base = path.basename(file);
  const ext = path.extname(file).toLowerCase();
  const c = {
    file: shell === 'posix' ? toShellPath(file, shell) : file,
    dir: path.dirname(file),
    base,
    name: path.basename(file, path.extname(file)),
    ext,
    shell,
    cfg,
    q: (v) => quote(shell === 'posix' ? toShellPath(v, shell) : v, shell),
  };

  try {
    let steps;
    const override = findOverride(cfg, base, ext);
    const lowerBase = base.toLowerCase();

    if (override) {
      steps = [cdStep(c.dir, shell), applyTemplate(override, c)];
    } else if (lowerBase === 'package.json') {
      steps = await pickNpmScript(c);
      if (!steps) return;
    } else if (BUILTIN_BY_NAME[lowerBase]) {
      steps = [cdStep(c.dir, shell), ...BUILTIN_BY_NAME[lowerBase](c)];
    } else if (BUILTIN_BY_EXT[ext]) {
      steps = BUILTIN_BY_EXT[ext](c);
      // Passos que já começam com cd (Cargo/.NET) não precisam de outro.
      if (!/^(cd|Set-Location)\b/.test(steps[0])) steps.unshift(cdStep(c.dir, shell));
    } else {
      vscode.window.showWarningMessage(
        `Quick Runner: sem comando para "${base}". Defina um em ${CFG}.commands.`
      );
      return;
    }

    if (cfg.get('clearBeforeRun')) steps.unshift(clearStep(shell));

    const terminal = getTerminal(c.dir, cfg.get('reuseTerminal'));
    terminal.show(!cfg.get('focusTerminal')); // true = preserva foco no editor
    terminal.sendText(chain(steps, shell), true);
  } catch (err) {
    vscode.window.showErrorMessage(`Quick Runner: ${err.message}`);
  }
}

/* ------------------------------------------------------------------ */
/* Ciclo de vida                                                       */
/* ------------------------------------------------------------------ */

function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand(CMD_ID, run));
}

function deactivate() {}

module.exports = { activate, deactivate };
