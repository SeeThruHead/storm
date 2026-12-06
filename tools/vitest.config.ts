import { packageSuite } from "@storm/testing/Suites.ts"

export default packageSuite({ name: "tools", include: ["*.test.ts"], covered: ["attribution.ts", "sparVendor.ts"] })
