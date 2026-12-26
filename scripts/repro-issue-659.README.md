# Issue #659 reproduction

Requires Windows, Git Bash, Bun, and an internet connection. From the repository
root, run each mode in PowerShell:

```powershell
& 'C:\Program Files\Git\bin\bash.exe' .\scripts\repro-issue-659.sh local chrome
& 'C:\Program Files\Git\bin\bash.exe' .\scripts\repro-issue-659.sh global chrome
& 'C:\Program Files\Git\bin\bash.exe' .\scripts\repro-issue-659.sh rc chrome
```

In the debug output, compare `chromiumBinary` under `web-ext config`: `local` and
`rc` load the configured path; `global` does not. Chrome may still open in
`global` mode because it is detected automatically. Stop each run with Ctrl+C.

Replace `chrome` with `opera-gx`, `opera`, or `firefox` to use another browser.
For a nonstandard installation, add the executable path as the third argument.

Each run installs WXT in a new temporary project with an isolated home directory.
The script prints both paths and leaves the temporary files available to inspect.
