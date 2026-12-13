import Link from "next/link";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";

describe("Button component Base UI nativeButton handling", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders native button, anchor render prop, and custom button render prop without Base UI warnings", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    render(
      <div>
        <Button>Default Button</Button>
        <Button render={<Link href="/sales/queries" />}>Client Queries</Button>
        <Button render={<button type="button" />}>Custom Button</Button>
      </div>,
    );

    expect(screen.getByRole("button", { name: "Default Button" }).tagName).toBe("BUTTON");
    expect(screen.getByRole("button", { name: "Client Queries" }).tagName).toBe("A");
    expect(screen.getByRole("button", { name: "Custom Button" }).tagName).toBe("BUTTON");

    const messages = [
      ...errorSpy.mock.calls.flat().map(String),
      ...warnSpy.mock.calls.flat().map(String),
    ];
    expect(messages.filter((m) => m.includes("Base UI"))).toEqual([]);
  });
});
