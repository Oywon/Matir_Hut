import { createContext } from 'react'
import type {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  RegistrationPendingResponse,
  User,
  UserRole,
} from '../api/types'

export interface OtpSignInResult {
  verified: boolean
  authenticated: boolean
  user: User | null
}

export interface AuthContextValue {
  user: User | null
  isAuthenticated: boolean
  isShowcase: boolean
  showcaseRole: 'farmer' | 'buyer' | null
  startShowcase: (role: 'farmer' | 'buyer') => void
  isLoading: boolean
  isDevMockSession: boolean
  devMockAvailable: boolean
  login: (payload: LoginPayload) => Promise<AuthResponse>
  register: (payload: RegisterPayload) => Promise<AuthResponse | RegistrationPendingResponse>
  requestOtp: (phone: string, purpose?: 'phone_verification' | 'password_reset') => Promise<{ message: string }>
  verifyOtpAndSignIn: (phone: string, code: string) => Promise<OtpSignInResult>
  logout: () => Promise<void>
  loginWithDevMock: (role: UserRole) => User | null
  refreshUser: () => Promise<User | null>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
