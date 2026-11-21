import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';

export const IS_PUBLIC_KEY = 'isPublic';
/** Bỏ qua JWT guard (ví dụ /auth/demo, /auth/login, /health). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export type AuthUser = { id: string };
export type AuthedRequest = Request & { user: AuthUser };

/** Lấy user đang đăng nhập: `me(@CurrentUser() user: AuthUser)`. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser =>
    ctx.switchToHttp().getRequest<AuthedRequest>().user,
);

// This file is used to define decorators for authentication in a NestJS application. It includes the following:
// 1. `Public` decorator: This decorator is used to mark certain routes as public, meaning they can be accessed without authentication. It uses the `SetMetadata` function to set a metadata key (`IS_PUBLIC_KEY`) to true for the route handler.
// 2. `AuthUser` type: This type defines the structure of the authenticated user object, which contains an `id` property of type string.
// 3. `AuthedRequest` type: This type extends the Express `Request` object to include a `user` property of type `AuthUser`, representing the authenticated user.
// 4. `CurrentUser` decorator: This decorator is used to extract the authenticated user from the request object in route handlers. It uses the `createParamDecorator` function to access the execution context and retrieve the user from the request.
