import { apiRequest } from './api';

type LoginResponse = {
  status: string;
  message: string;
  data?: {
    user: {
      id: number;
      name: string;
      email: string;
      role: 'customer' | 'staff';
    };
    token: string;
  };
};

export async function loginUser(email: string, password: string) {
  const result = await apiRequest<LoginResponse>('/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
    }),
  });

  const user = result?.data?.user;
  const token = result?.data?.token;
  const userId = Number(user?.id);

  if (
    result?.status !== 'success' ||
    !user ||
    !Number.isSafeInteger(userId) ||
    userId <= 0 ||
    typeof user.name !== 'string' ||
    typeof user.email !== 'string' ||
    (user.role !== 'customer' && user.role !== 'staff') ||
    typeof token !== 'string' ||
    !token.trim()
  ) {
    throw new Error('Respons login dari server tidak valid.');
  }

  return {
    user: {
      ...user,
      id: userId,
    },
    token,
  };
}