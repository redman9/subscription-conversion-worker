import { handleRequest } from "./app";
import type { AppEnv } from "./config";

export default {
  fetch(request, env): Promise<Response> {
    return handleRequest(request, env);
  },
} satisfies ExportedHandler<AppEnv>;
