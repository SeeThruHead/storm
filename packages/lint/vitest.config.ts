import { packageSuite } from "@storm/testing/Suites.ts"

export default packageSuite({ name: "lint", include: ["*.test.ts"], covered: ["layout.ts"] })
