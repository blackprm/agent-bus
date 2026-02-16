# Contributing to AgentBus

Thank you for your interest in contributing to AgentBus! This document provides guidelines for contributing to the project.

## Development Setup

1. **Fork and clone the repository**

```bash
git clone https://github.com/yourusername/agent-bus.git
cd agent-bus
```

2. **Install dependencies**

```bash
npm install
```

3. **Build the project**

```bash
npm run build
```

4. **Run tests**

```bash
npm test
npm run test:watch  # Watch mode
```

## Project Structure

```
agent-bus/
├── bin/                    # CLI entry points
│   ├── agent-bus-daemon.ts    # Main daemon
│   └── agent-bus-proxy.ts     # MCP proxy
├── src/
│   ├── core/              # Core engine and types
│   ├── tools/             # MCP tool implementations
│   ├── transport/         # HTTP/stdio transports
│   └── setup/             # Auto-configuration
├── skills/                # Agent skills
│   ├── agent-bus-leader/  # Leader skill
│   └── agent-bus-worker/  # Worker skill
├── docs/                  # Documentation
└── test/                  # Test files
```

## Code Guidelines

### TypeScript

- Use TypeScript strict mode
- Add proper type annotations
- Avoid `any` types when possible
- Use interfaces for public APIs

### Naming Conventions

- Files: `kebab-case.ts`
- Classes: `PascalCase`
- Functions/Variables: `camelCase`
- Constants: `UPPER_SNAKE_CASE`

### Code Style

- Use 2 spaces for indentation
- Use semicolons
- Use single quotes for strings
- Max line length: 100 characters

## Testing

- Write tests for new features
- Ensure all tests pass before submitting PR
- Test coverage should not decrease

```bash
npm test                    # Run all tests
npm run test:watch          # Watch mode
```

## Documentation

- Update README.md if adding new features
- Add JSDoc comments for public APIs
- Update docs/ directory for major changes
- Include examples for new tools/features

## Pull Request Process

1. **Create a feature branch**

```bash
git checkout -b feature/your-feature-name
```

2. **Make your changes**

- Write clear, concise commit messages
- Follow the code guidelines
- Add tests for new functionality

3. **Test your changes**

```bash
npm run build
npm test
```

4. **Update documentation**

- Update README.md if needed
- Add/update JSDoc comments
- Update relevant docs in docs/

5. **Submit pull request**

- Provide a clear description of the changes
- Reference any related issues
- Ensure CI passes

## Commit Message Guidelines

Use conventional commits format:

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `test`: Adding or updating tests
- `chore`: Maintenance tasks

**Examples:**
```
feat(tools): add bus_broadcast tool for multi-agent messaging

fix(engine): resolve race condition in message queue

docs(readme): add Python worker script example
```

## Adding New Features

### Adding a New MCP Tool

1. Create tool implementation in `src/tools/`
2. Add tool schema to appropriate category (address/data/control)
3. Wire up tool in engine (`src/core/engine.ts`)
4. Add tests in `test/`
5. Update `docs/TOOL-REFERENCE.md`

### Adding a New Transport

1. Create transport class in `src/transport/`
2. Implement required methods (connect, disconnect, send, receive)
3. Register transport in engine
4. Add configuration options
5. Document usage

### Adding a New Skill

1. Create skill directory in `skills/`
2. Add `SKILL.md` with skill definition
3. Update auto-config to install skill
4. Test with target AI tools
5. Document in README

## Reporting Issues

When reporting issues, please include:

- AgentBus version
- Operating system
- Node.js version
- AI tool and version (Claude Code, Codex CLI, etc.)
- Steps to reproduce
- Expected vs actual behavior
- Error messages/logs

## Questions?

Feel free to:
- Open an issue for questions
- Start a discussion in GitHub Discussions
- Check existing issues and docs

## Code of Conduct

- Be respectful and inclusive
- Welcome newcomers
- Focus on constructive feedback
- Help maintain a positive community

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
