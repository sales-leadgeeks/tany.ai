import { describe, expect, it } from "vitest";

import { serializeJsonLd, structuredData } from "./structured-data";

describe("structured data", () => {
  it("describes the owner and the price range of every service", () => {
    const data = structuredData({
      profile: { name: "Tanya", title: "Konsultan", email: "t@example.com" },
      skills: [{ name: "Go" }],
      services: [
        { id: "1", name: "Audit", currency: "IDR", priceRange: ["IDR 5000000", "IDR 7500000"], order: 0 },
        { id: "2", name: "Konsultasi", order: 1 },
      ],
      projects: [],
    }, "https://example.com");
    const [person, business] = data["@graph"];
    expect(person).toMatchObject({ "@type": "Person", name: "Tanya", jobTitle: "Konsultan", knowsAbout: ["Go"] });
    expect(business).toMatchObject({
      "@type": "ProfessionalService",
      makesOffer: [
        { itemOffered: { name: "Audit" }, priceSpecification: { priceCurrency: "IDR", minPrice: 5000000, maxPrice: 7500000 } },
        { itemOffered: { name: "Konsultasi" }, priceSpecification: undefined },
      ],
    });
  });

  it("cannot break out of its script element", () => {
    const json = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(json).not.toContain("<");
    expect(JSON.parse(json).name).toContain("</script>");
  });
});
