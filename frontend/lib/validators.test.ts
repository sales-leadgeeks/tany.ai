import { describe, expect, it } from "vitest";

import { i18nFor } from "@/tests/helpers/render";

import { projectSchema, serviceSchema } from "./validators";

const { t } = i18nFor();

const project = {
  title: " Toko ",
  description: "",
  tech_stack: [" Go ", " "],
  image_url: "",
  project_url: "",
  category: "",
  duration_label: "",
  price_label: "",
  budget_label: "",
};
const service = { name: "Audit", description: "", currency: "idr", price_min: 1, price_max: "2", duration_label: "" };

describe("projectSchema", () => {
  it.each(["javascript:alert(1)", "data:text/html,x", "ftp://example.com", "bukan url"])("rejects %s as a link", (url) => {
    const result = projectSchema(t).safeParse({ ...project, project_url: url });
    expect(result.error?.issues[0]).toMatchObject({ path: ["project_url"], message: "URL tidak valid" });
  });

  it("trims and drops empty technologies", () => {
    const { data } = projectSchema(t).safeParse({ ...project, project_url: "https://example.com" });
    expect(data).toMatchObject({ title: "Toko", tech_stack: ["Go"], project_url: "https://example.com" });
  });
});

describe("serviceSchema", () => {
  it("normalizes the currency and checks the price range", () => {
    expect(serviceSchema(t).safeParse(service).data).toMatchObject({ currency: "IDR", price_min: 1, price_max: 2 });
    const { error } = serviceSchema(t).safeParse({ ...service, price_min: 3 });
    expect(error?.issues[0].path).toEqual(["price_max"]);
  });
});
