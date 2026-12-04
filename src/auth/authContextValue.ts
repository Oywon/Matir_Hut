import { createContext } from 'react'
import type {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  RegistrationPendingResponse,
  User,
  UserRole,
} from '../api/types'

export interface AuthContextValue {
  user: User | null
  isAuthenticated: boolean
  isLoading: boolean
  isDevMockSession: boolean
  devMockAvailable: boolean
  login: (payload: LoginPayload) => Promise<AuthResponse>
  register: (payload: RegisterPayload) => Promise<AuthResponse | RegistrationPendingResponse>
  logout: () => Promise<void>
  loginWithDevMock: (role: UserRole) => User | null
  refreshUser: () => Promise<User | null>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
