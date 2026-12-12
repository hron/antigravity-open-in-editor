import { ZedAdapter } from "./zed.js";

export interface OpenWorkspaceRequest {
  workspacePath: string;
}

export interface LaunchResult {
  editorId: string;
  editorDisplayName: string;
  binary: string;
  args: string[];
  workspacePath: string;
}

export interface EditorAdapter {
  readonly id: string;
  readonly displayName: string;
  resolveBinary(env?: NodeJS.ProcessEnv): Promise<string | null>;
  buildOpenArgs(request: OpenWorkspaceRequest): string[];
  openWorkspace(request: OpenWorkspaceRequest): Promise<LaunchResult>;
}

export class EditorRegistry {
  private readonly adapters = new Map<string, EditorAdapter>();
  private readonly defaultEditorId: string;

  constructor(adapters: EditorAdapter[], defaultEditorId = "zed") {
    for (const adapter of adapters) {
      this.adapters.set(adapter.id, adapter);
    }
    this.defaultEditorId = defaultEditorId;
  }

  getEditor(id?: string): EditorAdapter {
    const requested = (id || process.env.OPEN_IN_EDITOR_BACKEND || this.defaultEditorId).trim();
    const adapter = this.adapters.get(requested);
    if (!adapter) {
      const available = [...this.adapters.keys()].join(", ");
      throw new Error(`Unknown editor "${requested}". Available editors: ${available}`);
    }
    return adapter;
  }

  listEditors(): Array<{ id: string; displayName: string }> {
    return [...this.adapters.values()].map((a) => ({
      id: a.id,
      displayName: a.displayName,
    }));
  }
}

export function createDefaultRegistry(): EditorRegistry {
  return new EditorRegistry([new ZedAdapter()], "zed");
}
