import chalk from "chalk";
import { resetTool } from "../services/syncers";
import { SUPPORTED_TOOLS } from "../constants/tools";
import { getToolById, resolveToolId } from "../utils/tool-utils";
import { resolveHomePath } from "../utils/file";
import { restoreFromBackup, listBackupsForFile } from "../utils/backup";

export async function runConfigure(
  toolInput: string,
  apiKey: string,
  model?: string,
  dryRun?: boolean
) {
  const toolId = resolveToolId(toolInput);
  if (!getToolById(toolId)) {
    console.error(chalk.red(`❌ Tool không hợp lệ: ${toolId}`));
    console.log(chalk.gray(`Các tool hỗ trợ: ${SUPPORTED_TOOLS.map((t) => t.id).join(", ")}`));
    process.exit(1);
  }
  const { runGatewayCommand } = await import("./gateway-cmd");
  await runGatewayCommand("install", { only: [toolId], force: true, model, dryRun }, apiKey);
}

export async function runRestore(toolInput: string, backupPath?: string) {
  const toolId = resolveToolId(toolInput);
  const tool = getToolById(toolId);
  if (!tool) {
    console.error(chalk.red(`❌ Tool không hợp lệ: ${toolId}`));
    process.exit(1);
  }

  if (backupPath) {
    const target = resolveHomePath(tool.configFile);
    const { restored, target: restoredTarget } = await restoreFromBackup(backupPath, target);
    console.log(chalk.green(`\n✅ Đã khôi phục ${restoredTarget} từ ${restored}\n`));
    return;
  }

  const result = await resetTool(toolId);
  if (result.success) {
    console.log(chalk.green(`\n✅ ${result.message}`));
    if (result.backupPath) console.log(chalk.gray(`   Từ backup: ${result.backupPath}\n`));
    return;
  }

  const configPath = resolveHomePath(tool.configFile);
  const backups = await listBackupsForFile(configPath);
  console.error(chalk.red(`\n❌ ${result.message}`));
  if (backups.length > 0) {
    console.log(chalk.yellow("\nBackup có sẵn:"));
    backups.slice(0, 5).forEach((b) => console.log(chalk.gray(`  • ${b}`)));
  }
  process.exit(1);
}
