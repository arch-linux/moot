# Contributing to Moot

Thanks for your interest in contributing to Moot! This document outlines how to get started.

## Development Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/archlinuxusa/moot.git
   cd moot
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Run in development mode**
   ```bash
   npm run dev
   ```

4. **Run tests**
   ```bash
   npm test           # Run once
   npm run test:watch # Watch mode
   ```

## Project Structure

```
src/
├── index.ts       # MCP server entry point and tool handlers
├── types.ts       # TypeScript interfaces
└── db/
    ├── index.ts   # MootDB class - database operations
    └── schema.ts  # SQLite schema and FTS5 setup

tests/
└── db.test.ts     # Database layer tests
```

## Making Changes

1. **Create a branch** for your changes
   ```bash
   git checkout -b feature/my-feature
   ```

2. **Make your changes** and ensure:
   - Tests pass: `npm test`
   - TypeScript compiles: `npm run build`

3. **Write tests** for new functionality

4. **Submit a pull request** with a clear description of changes

## Code Style

- Use TypeScript strict mode
- Follow existing patterns in the codebase
- Keep functions focused and small
- Add JSDoc comments for public APIs

## Testing

We use [Vitest](https://vitest.dev/) for testing. Tests live in the `tests/` directory.

```bash
# Run all tests
npm test

# Watch mode
npm run test:watch

# Run specific test file
npx vitest run tests/db.test.ts
```

## Reporting Issues

- Use GitHub Issues for bug reports and feature requests
- Include reproduction steps for bugs
- Check existing issues before creating new ones

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
