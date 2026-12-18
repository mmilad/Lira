# class named export

- **legal**: no
- **rules**: D004 kind-before-name, D053 reserved target names
- **notes**: The parser reads `export` after `class` as the identifier, but TypeScript reserves the word, so the generated `class export {}` would not compile.
