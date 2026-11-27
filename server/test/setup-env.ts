// Chạy trước mỗi file test e2e (jest "setupFiles"): dùng DB test thay cho DB dev.
import { loadTestEnv } from './test-env';

loadTestEnv();
