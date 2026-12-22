/**
 * Parses a `heroku ...` call written in an editor, along with
 * the `NAME=value;` assignments that precede it, into an argv
 * array. Nothing here is executed by a shell. Anything that would
 * need a shell (pipes, substitution, redirects, chaining) is rejected.
 */
const SHELL_METACHARS = new Set([';', '|', '&', '<', '>', '`', '(', ')', '\n', '\r']);

/**
 * Tokenizes a string using POSIX-like quoting rules.
 *
 * @param input The text to tokenize
 * @param vars Variables available for `$NAME`/`${NAME}` expansion
 * @returns The tokens
 */
function tokenize(input: string, vars: Map<string, string>): string[] {
  const tokens: string[] = [];
  let current = '';
  let inToken = false;
  let quote: '"' | "'" | undefined;

  const expand = (i: number): number => {
    const braced = input[i + 1] === '{';
    const start = i + (braced ? 2 : 1);
    let end = start;
    while (end < input.length && /\w/.test(input[end])) {
      end++;
    }
    const name = input.slice(start, end);
    if (!name || (braced && input[end] !== '}')) {
      throw new Error('Unsupported variable expansion');
    }
    if (!vars.has(name)) {
      throw new Error(`Unresolved variable: ${name}`);
    }
    current += vars.get(name);
    return braced ? end : end - 1;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote === "'") {
      if (ch === "'") {
        quote = undefined;
      } else {
        current += ch;
      }
    } else if (quote === '"') {
      if (ch === '"') {
        quote = undefined;
      } else if (ch === '\\' && /["\\$`]/.test(input[i + 1] ?? '')) {
        current += input[++i];
      } else if (ch === '$') {
        i = expand(i);
      } else if (ch === '`' || ch === '\n' || ch === '\r') {
        throw new Error('Unsupported shell syntax');
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      inToken = true;
    } else if (ch === '\\') {
      if (i + 1 >= input.length) {
        throw new Error('Trailing backslash');
      }
      current += input[++i];
      inToken = true;
    } else if (ch === '$') {
      i = expand(i);
      inToken = true;
    } else if (SHELL_METACHARS.has(ch)) {
      throw new Error('Unsupported shell syntax');
    } else if (/\s/.test(ch)) {
      if (inToken || current) {
        tokens.push(current);
        current = '';
        inToken = false;
      }
    } else {
      current += ch;
      inToken = true;
    }
  }
  if (quote) {
    throw new Error('Unterminated quote');
  }
  if (inToken || current) {
    tokens.push(current);
  }
  return tokens;
}

/**
 * Parses assignments and a heroku call into CLI args.
 *
 * @param assignments Text such as `APP="my-app"; BRANCH=main; `
 * @param hydratedCommand The call text such as `heroku ps --app $APP`
 * @returns The args to pass to the Heroku CLI (excluding the leading `heroku`)
 * @throws Error when the text is not a plain heroku invocation
 */
export function parseHerokuCall(assignments: string, hydratedCommand: string): string[] {
  const vars = new Map<string, string>();
  for (const stmt of assignments.split(';')) {
    if (!stmt.trim()) {
      continue;
    }
    const match = /^\s*([A-Za-z_]\w*)=(.*)$/s.exec(stmt);
    if (!match) {
      throw new Error('Unsupported assignment');
    }
    const values = tokenize(match[2], vars);
    if (values.length > 1) {
      throw new Error('Unsupported assignment');
    }
    const value = values[0] ?? '';
    vars.set(match[1], value);
  }
  const [bin, ...args] = tokenize(hydratedCommand, vars);
  if (bin !== 'heroku') {
    throw new Error('Only heroku commands can be run');
  }
  return args;
}
