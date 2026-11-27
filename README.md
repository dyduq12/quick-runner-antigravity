# Quick Runner AntiGravity

Extensão minimalista e sem dependências para VS Code e IDEs baseadas em Code-OSS (como o AntiGravity). Executa o arquivo atual no terminal integrado com um clique.

## Como usar

- Botão direito em um arquivo no Explorador, ou no editor: **Executar no Terminal (Quick Run)**.
- Botão Play no topo do editor.
- Atalho: `Ctrl+Alt+R` (`Cmd+Alt+R` no macOS).
- Paleta de comandos: `Quick Runner: Executar no Terminal (Quick Run)`.

## Linguagens e arquivos suportados

| Arquivo | Comando |
|---|---|
| `.py` | `python` (Windows) / `python3` (Linux, macOS) |
| `.js` `.mjs` `.cjs` | `node` |
| `.ts` | `npx tsx` (configurável: `npx ts-node`, `bun`) |
| `.c` / `.cpp` | `gcc` / `g++` e executa o binário (gerado na pasta temporária) |
| `.rs` | `cargo run` se houver `Cargo.toml` acima; senão `rustc` + execução |
| `.go` | `go run` |
| `.java` | `java Arquivo.java` (JDK 11+, arquivo único) |
| `.cs` | `dotnet run` com `.csproj` acima; senão `dotnet run arquivo.cs` (.NET SDK 10+) |
| `.php` `.rb` `.lua` `.pl` `.r` | `php`, `ruby`, `lua`, `perl`, `Rscript` |
| `.sh` `.bash` | `bash` |
| `.ps1` | `powershell` (Windows) / `pwsh` (outros) |
| `.bat` `.cmd` | `cmd /c` (somente Windows) |
| `package.json` | QuickPick com os scripts, depois `npm run <script>` |
| `Makefile` | `make` |
| `docker-compose.yml` / `compose.yml` | `docker-compose -f <arquivo> up` |

Os interpretadores e compiladores precisam estar instalados e no `PATH`.

## Configurações

| Chave | Padrão | Descrição |
|---|---|---|
| `quickRunnerAntiGravity.commands` | `{}` | Sobrescreve comandos por extensão ou nome de arquivo |
| `quickRunnerAntiGravity.reuseTerminal` | `true` | Reutiliza o terminal "Quick Run" |
| `quickRunnerAntiGravity.clearBeforeRun` | `false` | Limpa o terminal antes de executar |
| `quickRunnerAntiGravity.saveBeforeRun` | `true` | Salva o arquivo antes de executar |
| `quickRunnerAntiGravity.focusTerminal` | `false` | Foca o terminal após executar |
| `quickRunnerAntiGravity.pythonCommand` | `""` | Executável do Python |
| `quickRunnerAntiGravity.typescriptRunner` | `npx tsx` | Runner de `.ts` |
| `quickRunnerAntiGravity.cCompiler` | `gcc` | Compilador C |
| `quickRunnerAntiGravity.cppCompiler` | `g++` | Compilador C++ |

### Comandos personalizados

No `settings.json`:

```json
"quickRunnerAntiGravity.commands": {
  ".py": "python3 -u ${file}",
  ".kt": "kotlinc ${file} -include-runtime -d ${exe}.jar && java -jar ${exe}.jar",
  "docker-compose.yml": "docker compose -f ${file} up"
}
```

Variáveis: `${file}`, `${fileDir}`, `${fileBasename}`, `${fileBasenameNoExt}`, `${exe}`. Elas já vêm com aspas adequadas ao shell, então não adicione aspas manualmente. Overrides têm prioridade sobre os comandos internos.

## Limitações

- No `cmd.exe`, o caractere `%` em nomes de arquivo pode ser expandido pelo shell.
- Não funciona em workspaces não confiáveis ou virtuais.
- Encadeamento de comandos em overrides depende do shell (`&&` não existe no PowerShell 5.1).

## Empacotamento (.vsix)

```bash
npm install
npx vsce package
```

Isso gera `quick-runner-antigravity-1.0.0.vsix`.

Instalação:

```bash
code --install-extension quick-runner-antigravity-1.0.0.vsix
```

No AntiGravity ou outro fork, use o menu de extensões, opção "Install from VSIX...", ou o CLI do próprio fork.

## Licença

Eduardo Borborema Source-Available & Non-Commercial License v1.0. Uso não comercial permitido com atribuição; uso comercial exige licença separada. Veja o arquivo [LICENSE](LICENSE) para os termos completos e o contato para licenciamento comercial.
