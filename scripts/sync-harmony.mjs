/** 把最新的 Web 构建复制进鸿蒙 HAP 的 rawfile。修改前端后、打包 HAP 前执行。 */
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve("dist");
const target = resolve("harmony/entry/src/main/resources/rawfile/www");
if (!existsSync(dist)) throw new Error("dist 不存在，请先运行 npm run build");
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(dist, target, { recursive: true });
console.log(`已同步 Web 构建到 ${target}`);
