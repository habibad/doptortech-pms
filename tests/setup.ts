import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// Allow modules guarded by `import "server-only"` to execute inside Node/Vitest unit tests.
vi.mock("server-only", () => ({}));
