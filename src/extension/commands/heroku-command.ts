import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { exec, spawn } from 'node:child_process';

import fs from 'node:fs';
import { resolveHerokuExecutable } from '../utils/resolve-heroku-executable';
import vscode from 'vscode';
import { RunnableCommand } from '../meta/command';
import { generateRequestInit } from '../utils/generate-service-request-init';

export type HerokuCommandCompletionInfo = { exitCode: number | string; errorMessage: string; output: string };

/**
 * The HerokuCommand is a base class that can
 * be used when authoring a command that delegates
 * to the Heroku CLI.
 */
export abstract class HerokuCommand<T> extends AbortController implements Disposable, RunnableCommand<T> {
  public static exec: typeof exec = exec;
  public static spawn: typeof spawn = spawn;

  /**
   * Runs the Heroku CLI with an argument array. No shell is
   * involved on any platform so argument values are never
   * interpreted as shell syntax.
   *
   * @param args The arguments to pass to the Heroku CLI (excluding `heroku`)
   * @param options Spawn options. `shell` is always forced to false.
   * @returns The spawned child process
   */
  public static spawnCli(args: string[], options: SpawnOptions = {}): ChildProcess {
    const { file, prefixArgs } = resolveHerokuExecutable();
    return HerokuCommand.spawn(file, [...prefixArgs, ...args], { ...options, shell: false });
  }

  protected readonly context: vscode.ExtensionContext | undefined;
  protected readonly outputChannel: vscode.OutputChannel | undefined;

  /**
   * Constructs a new HerokuCommand
   *
   * @param outputChannel The optional output channel. This can be used to pipe the Heroku CLI stdout or sdterr messages.
   * @param context The extension context.
   */
  public constructor(outputChannel?: vscode.OutputChannel, context?: vscode.ExtensionContext) {
    super();
    this.outputChannel = outputChannel;
    this.context = context;
  }

  /**
   * Waits for the specified child process to complete.
   * Completion is defied as exiting with or without a code
   * or the child process closing, whichever is first.
   *
   * If an OutputChannel is provided, the output
   * of the child process will be written to the OutputChannel. If a
   * Terminal is provided, the output of the child process will be
   * written to the Terminal.
   *
   * @param childProcess The child process to wait on.
   * @param outputWriter The output channel or terminal to write to. This can be used to pipe the Heroku CLI stdout or sdterr messages.
   * @returns HerokuCommandCompletionInfo
   */
  public static async waitForCompletion(
    childProcess: ChildProcess,
    outputWriter?: vscode.OutputChannel | { sendText?: (text: string) => void }
  ): Promise<HerokuCommandCompletionInfo> {
    let output = '';
    let errorMessage = '';

    const writeText = (data: string): void => {
      if (this.isOutputChannel(outputWriter)) {
        outputWriter?.appendLine?.(data);
      } else {
        outputWriter?.sendText?.(data);
      }
    };

    childProcess.stdout?.addListener('data', (data: string) => {
      writeText(data);
      output += data;
    });

    childProcess.stderr?.addListener('data', (data: string) => {
      writeText(data);
      errorMessage += data;
    });

    const exitCode = await Promise.race([
      new Promise<number>((resolve) => {
        childProcess.once('exit', (code: number, signal: string) => {
          resolve(code ?? signal);
        });
      }),
      new Promise<number>((resolve) => {
        childProcess.once('close', (code: number, signal: string) => {
          resolve(code ?? signal);
        });
      }),
      new Promise<string>((resolve) => {
        childProcess.once('error', (error: Error) => {
          resolve(error.toString());
        });
      })
    ]);

    return { exitCode, output, errorMessage };
  }

  /**
   * Tests whether the specified object is an OutputChannel
   *
   * @param obj The object to test
   * @returns boolean indicating whether the object is an OutputChannel
   */
  protected static isOutputChannel(obj: unknown): obj is vscode.OutputChannel {
    return !!obj && typeof obj === 'object' && 'appendLine' in obj;
  }

  /**
   * Disposes of any pending API requests or
   * child processes.
   */
  public [Symbol.dispose](): void {
    this.abort();
  }

  /**
   * Gets the working directory of the current workspace.
   * If no workspace is open, the current directory is returned.
   *
   * @returns string the path of the working director
   */
  protected getWorkingDirectory = (): string => {
    if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
      return process.cwd(); // Fallback to current directory
    }

    // Use fsPath instead of path for better cross-platform compatibility
    const workspacePath = vscode.workspace.workspaceFolders[0].uri.fsPath;

    try {
      // Verify the directory exists and is accessible
      fs.accessSync(workspacePath, fs.constants.R_OK | fs.constants.X_OK);
      return workspacePath;
    } catch (error) {
      return process.cwd(); // Fallback if workspace path is inaccessible
    }
  };

  /**
   * Gets the CLI environment variables for the current session.
   *
   * @returns Promise<Record<string, string>>
   */
  protected async getCLIHeaders(): Promise<string> {
    const { headers = {} } = await generateRequestInit();
    let userAgent = Reflect.get(headers, 'User-Agent') as string;
    userAgent = `heroku-cli::${userAgent}`;

    Reflect.set(headers, 'User-Agent', userAgent);
    return JSON.stringify(headers);
  }

  public abstract run(...args: unknown[]): T | PromiseLike<T>;
}
