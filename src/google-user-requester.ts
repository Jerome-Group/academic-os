import { readFile } from "node:fs/promises";

import { GoogleAuth, UserRefreshClient } from "google-auth-library";

import { OperationalError } from "./operational-error.js";

export class GoogleUserRequester {
  readonly scopes: string[];
  #auth?: Promise<GoogleAuth<UserRefreshClient>>;

  constructor(
    readonly credentialPath: string,
    scope: string | string[],
  ) {
    this.scopes = typeof scope === "string" ? [scope] : scope;
  }

  async request<T>(options: Parameters<GoogleAuth["request"]>[0]) {
    this.#auth ??= this.load();
    return (await this.#auth).request<T>(options);
  }

  private async load() {
    try {
      const bytes = await readFile(this.credentialPath, "utf8");
      const authClient = UserRefreshClient.fromJSON(JSON.parse(bytes));
      return new GoogleAuth({ authClient, scopes: this.scopes });
    } catch {
      throw new OperationalError(
        "operational-failure",
        "Cannot load the configured Google user credential.",
      );
    }
  }
}
