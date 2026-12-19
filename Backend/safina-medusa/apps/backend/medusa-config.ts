import { loadEnv, defineConfig } from "@medusajs/framework/utils";

loadEnv(process.env.NODE_ENV || "development", process.cwd());

const INSECURE_DEFAULTS = new Set([
  "supersecret",
  "safina_dev_jwt_secret_change_in_production",
  "safina_dev_cookie_secret_change_in_production",
  "replace_with_64_char_hex_secret",
]);

const isProd = process.env.NODE_ENV === "production";
const jwtSecret = process.env.JWT_SECRET?.trim();
const cookieSecret = process.env.COOKIE_SECRET?.trim();
const databaseUrl = process.env.DATABASE_URL?.trim();

if (isProd) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set in production");
  }
  if (!jwtSecret || INSECURE_DEFAULTS.has(jwtSecret) || jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set to a strong random value (min 32 chars) in production",
    );
  }
  if (
    !cookieSecret ||
    INSECURE_DEFAULTS.has(cookieSecret) ||
    cookieSecret.length < 32
  ) {
    throw new Error(
      "COOKIE_SECRET must be set to a strong random value (min 32 chars) in production",
    );
  }
  if (!process.env.STORE_CORS?.trim() || !process.env.ADMIN_CORS?.trim()) {
    throw new Error(
      "STORE_CORS and ADMIN_CORS must be explicitly set in production",
    );
  }
}

const bootSessionSuffix =
  process.env.MULTI_INSTANCE === "true" ? "" : `_${Date.now().toString(36)}`;

module.exports = defineConfig({
  projectConfig: {
    databaseUrl,
    ...(process.env.REDIS_URL ? { redisUrl: process.env.REDIS_URL } : {}),
    sessionOptions: {
      // Changing cookie name per backend boot ensures reopening/restarting the service mandates fresh login
      name: `safina_admin_sid${bootSessionSuffix}`,
      rolling: true,
      resave: false,
      saveUninitialized: false,
    },
    cookieOptions: {
      // Session-only cookie (cleared on browser close) instead of Medusa's 10-hour persistent cookie
      maxAge: undefined,
      httpOnly: true,
    },
    http: {
      storeCors: process.env.STORE_CORS || "http://localhost:3000",
      adminCors:
        process.env.ADMIN_CORS || "http://localhost:9000,http://localhost:7001",
      authCors:
        process.env.AUTH_CORS || "http://localhost:3000,http://localhost:9000",
      jwtSecret: jwtSecret || "supersecret",
      cookieSecret: cookieSecret || "supersecret",
    },
  },
  modules: [
    {
      resolve: "./src/modules/chatbot",
    },
    {
      resolve: "./src/modules/visualizer",
    },
    {
      resolve: "./src/modules/appointment",
    },
    {
      resolve: "./src/modules/announcement",
    },
    {
      resolve: "./src/modules/favorite",
    },
    {
      resolve: "./src/modules/cms",
    },
    {
      resolve: "./src/modules/analytics",
    },
    {
      resolve: "./src/modules/lead",
    },
    {
      resolve: "./src/modules/inventory-audit",
    },
    {
      resolve: "@medusajs/file",
      options: {
        providers: [
          {
            resolve:
              "@jaykanjia/medusa-file-cloudinary/providers/file-cloudinary",
            id: "cloudinary",
            options: {
              apiKey: process.env.CLOUDINARY_API_KEY,
              apiSecret: process.env.CLOUDINARY_API_SECRET,
              cloudName: process.env.CLOUDINARY_CLOUD_NAME,
              secure: true,
            },
          },
        ],
      },
    },
  ],
});
