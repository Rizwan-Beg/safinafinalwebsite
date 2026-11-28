import { loadEnv, defineConfig } from '@medusajs/framework/utils'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    }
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
      resolve: "@medusajs/file",
      options: {
        providers: [
          {
            resolve: "@jaykanjia/medusa-file-cloudinary/providers/file-cloudinary",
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
    }
  ]
})
