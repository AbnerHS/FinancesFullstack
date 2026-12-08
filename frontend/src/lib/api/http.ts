import axios from "axios"

import { apiBaseUrl } from "@/lib/env.ts"
import { useAuthStore } from "@/stores/auth-store.ts"

type RetriableConfig = {
  _retry?: boolean
  headers?: Record<string, string>
  url?: string
}

const defaultHeaders: Record<string, string> = {
  "Content-Type": "application/json",
}

if (apiBaseUrl.includes("ngrok-free.dev")) {
  defaultHeaders["ngrok-skip-browser-warning"] = "1"
}

// Token pessoal (`fin_pat_...`) do widget de painel (/widget): substitui a sessão do app. Com ele
// não há refresh: um 401 quer dizer token revogado.
let apiToken: string | null = null

export function setApiToken(token: string | null) {
  apiToken = token
}

export const http = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  headers: defaultHeaders,
})

http.interceptors.request.use((config) => {
  const accessToken = apiToken ?? useAuthStore.getState().accessToken

  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  } else {
    delete config.headers.Authorization
  }

  return config
})

http.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config as RetriableConfig | undefined
    const statusCode = error.response?.status

    // A API responde 401 para token ausente/expirado (403 é acesso negado de verdade).
    if (!originalRequest || statusCode !== 401 || originalRequest._retry || apiToken) {
      return Promise.reject(error)
    }

    if (
      originalRequest.url?.includes("/auth/login") ||
      originalRequest.url?.includes("/auth/google") ||
      originalRequest.url?.includes("/auth/refresh") ||
      originalRequest.url?.includes("/auth/register") ||
      originalRequest.url?.includes("/auth/logout")
    ) {
      return Promise.reject(error)
    }

    originalRequest._retry = true

    try {
      const newAccessToken = await useAuthStore.getState().refreshAccessToken()
      if (!newAccessToken) {
        return Promise.reject(error)
      }

      originalRequest.headers = {
        ...originalRequest.headers,
        Authorization: `Bearer ${newAccessToken}`,
      }

      return http(originalRequest)
    } catch (refreshError) {
      useAuthStore.getState().clearTokens()
      return Promise.reject(refreshError)
    }
  }
)
