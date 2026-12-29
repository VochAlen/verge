# Tests

`npm test` runs `compiler.test.ts`.

- `runs(name, code, check)` compiles a program and runs the check twice: on the generated JavaScript and through the IR interpreter.
- `fails(name, code, codes)` expects exactly the given error codes and no others.
- `typed(name, code, ts)` checks TypeScript code that uses the generated `.d.ts`. `@ts-expect-error` marks what must be rejected.

Rule: every fixed bug gets a permanent test.
