export function getBasePath(): string {
  const envPublic = (process.env.PUBLIC_URL || "").replace(/\/+$/, "");
  if (envPublic && envPublic !== ".") {
    return envPublic;
  }
  if (typeof window !== "undefined") {
    const path = window.location.pathname;
    if (path === "/smoothjazz" || path.startsWith("/smoothjazz/")) {
      return "/smoothjazz";
    }
  }
  return "";
}

export function apiUrl(endpoint: string): string {
  const normalized = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const envApi = (process.env.REACT_APP_API_URL || "").replace(/\/+$/, "");
  if (envApi) {
    return `${envApi}${normalized}`;
  }
  return `${getBasePath()}${normalized}`;
}

export function socketConfig(): { url: string; path: string } {
  const envApi = (process.env.REACT_APP_API_URL || "").replace(/\/+$/, "");
  if (envApi) {
    return { url: envApi, path: "/socket.io" };
  }
  const base = getBasePath();
  return {
    url: typeof window !== "undefined" ? window.location.origin : "",
    path: `${base}/socket.io`,
  };
}
