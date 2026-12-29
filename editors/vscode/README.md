# Verge for VS Code

Support for Verge contracts (`.vg` files):

- syntax colors
- errors underlined as you type, with the same messages as `verge check`, also when the cause is in an imported file
- snippets: `schema`, `where`, `union` and `fnr`
- bracket matching, comments and indentation

The compiler is built in, so there is nothing else to install.

## Settings

| Setting | Values | Default |
|---|---|---|
| `verge.language` | `en`, `me` (Montenegrin) | `en` |

## Build and install from source

```bash
npm install
npm run package
code --install-extension verge-language.vsix
```

Or in VS Code: Extensions → `…` → **Install from VSIX…**

`npm test` checks the types, the error positions and the grammar.
