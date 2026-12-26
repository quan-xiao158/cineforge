const { NestFactory, ModulesContainer, MetadataScanner } = require('@nestjs/core');
const { PATH_METADATA } = require('@nestjs/common/constants');
const { AppModule } = require('../dist/app.module');
const fs = require('fs');
const path = require('path');

const OUTPUT_FILE = '/tmp/routes/closed-domain-server-routes.json';

try { fs.unlinkSync(OUTPUT_FILE); } catch {}

function defaultCardDataRegistration(app) {
  const defaultFiles = ['module', 'controller', 'service'].map(
    (kind) => path.join(__dirname, `../dist/card-data/card-data.${kind}.js`),
  );
  if (!defaultFiles.every((file) => fs.existsSync(file))) return false;
  const { CardDataModule } = require(defaultFiles[0]);
  const { CardDataController } = require(defaultFiles[1]);
  const { CardDataService } = require(defaultFiles[2]);
  if (![CardDataModule, CardDataController, CardDataService].every(
    (type) => typeof type === 'function',
  )) return false;
  const scanner = new MetadataScanner();
  const matches = [];
  for (const module of app.get(ModulesContainer).values()) {
    for (const controller of module.controllers.values()) {
      const type = controller.metatype;
      const controllerPaths = [].concat(Reflect.getMetadata(PATH_METADATA, type) ?? []);
      for (const name of scanner.getAllMethodNames(type.prototype)) {
        const handlerPaths = [].concat(Reflect.getMetadata(PATH_METADATA, type.prototype[name]) ?? []);
        const matchesPath = controllerPaths.some(base => handlerPaths.some(route =>
          `/${base}/${route}`.replace(/\/+/g, '/').replace(/\/$/, '') === '/api/dy_card/data'));
        if (!matchesPath) continue;
        const provider = module.providers.get(CardDataService);
        matches.push(module.metatype === CardDataModule &&
          type === CardDataController && name === 'getDyCardData' &&
          controller.instance?.constructor === CardDataController &&
          provider?.metatype === CardDataService &&
          provider.instance?.constructor === CardDataService && !provider.inject);
      }
    }
  }
  return matches.length === 1 && matches[0] === true;
}

async function main() {
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.init();

  const server = app.getHttpAdapter().getInstance();
  const defaultRegistration = defaultCardDataRegistration(app);
  const routes = (server.router ?? server._router)?.stack
    ?.filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
      defaultCardDataRegistration: layer.route.path === '/api/dy_card/data' && defaultRegistration,
    })) ?? [];

  const outDir = path.dirname(OUTPUT_FILE);
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(routes, null, 2));

  await app.close();
}

main().catch(error => {
  console.error('[extract-routes] failed to extract closed-domain routes', error);
  process.exitCode = 1;
});
