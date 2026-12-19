# Scriptsold for VS Code

Underlines calls to APIs that have shut down or are about to, runtimes past their end of life and deprecated packages, right in the editor.

![A call to an API that shut down, underlined in the editor](images/1-diagnostic.png)

## What it does

- **Underlines the call.** JavaScript, TypeScript, Python, Go, Ruby, PHP, Java, Kotlin, C#, Swift, Rust, shell, YAML, Terraform and more: any file that calls a listed API by its address, its SDK or its auth header. An API that already shut down, or shuts down within 90 days, is an error; one further away is a warning.
- **Hover for the facts.** The date it shut down or shuts down, what the vendor said, a link to the vendor's own notice, and what replaces it.
- **Quick fix.** Where a drop-in replacement exists, "Rewrite the call" replaces it with working code. You always see the change as a preview first, and the TODO lines name anything the new call cannot fill.
- **Dependency files.** package.json, package-lock.json, requirements.txt, pyproject.toml, Pipfile.lock, go.mod, Cargo.toml, composer.json, Gemfile.lock, pom.xml, build.gradle, Dockerfile, .nvmrc and .python-version: deprecated packages and runtimes past their end of life are underlined on their name.
- **Status bar.** How many are in the open file; click it to open the Problems list.

![Hover: the date, the vendor's notice and what replaces it](images/2-hover.png)

![Quick fix: rewrite the call, with a preview first](images/3-quick-fix.png)

## Privacy

Your code is read on your machine and never sent anywhere: the list of dead and dying APIs ships inside the extension. For dependency files, only package names, versions and runtime versions are sent to scriptsold.com to check their end-of-life dates, the same as the Scriptsold CLI and the Scan page. Turn that off with `scriptsold.checkDependencies`.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `scriptsold.failLevel` | `scheduled` | What shows as an error: `ended` (already shut down), `scheduled` (also shutting down within the set days) or `deprecated` (also deprecated and moved). Everything else on the list is a warning. |
| `scriptsold.days` | `90` | How close an announced shutdown must be to count as an error. |
| `scriptsold.checkDependencies` | `true` | Check dependency files (sends package names and versions only). |
| `scriptsold.enabled` | `true` | Turn the extension off without uninstalling it. |

Command: **Scriptsold: Check this file**.

## Also in CI and before every commit

The same check runs in GitHub Actions, GitLab, Bitbucket, Azure Pipelines, Jenkins and as a pre-commit hook: [scriptsold.com/ci](https://scriptsold.com/ci/). Scan a whole project in the browser: [scriptsold.com/scan](https://scriptsold.com/scan/).

## The list

Every entry cites the vendor's own notice, and each one has a page at [watch.scriptsold.com](https://watch.scriptsold.com/). Something missing? Open an issue on this repository.
