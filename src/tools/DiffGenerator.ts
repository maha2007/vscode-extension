import * as Diff from "diff";

export interface DiffResult {
  unifiedDiff: string;
  additions: number;
  deletions: number;
}

/**
 * Generates accurate unified diffs by computing them locally
 * instead of relying on LLM-generated diffs with incorrect line numbers
 */
export class DiffGenerator {
  /**
   * Generate a unified diff between old and new content
   *
   * @param filePath - The file path (used in diff header)
   * @param oldContent - Original file content
   * @param newContent - Modified file content
   * @param contextLines - Number of context lines to include (default: 3)
   * @returns Unified diff string in standard git diff format
   */
  static generateUnifiedDiff(
    filePath: string,
    oldContent: string,
    newContent: string,
    contextLines: number = 3
  ): DiffResult {
    // Create the patch using the diff library
    const patch = Diff.createPatch(
      filePath,
      oldContent,
      newContent,
      "original",
      "modified",
      { context: contextLines }
    );

    // Count additions and deletions
    const lines = patch.split("\n");
    let additions = 0;
    let deletions = 0;

    for (const line of lines) {
      if (line.startsWith("+") && !line.startsWith("+++")) {
        additions++;
      } else if (line.startsWith("-") && !line.startsWith("---")) {
        deletions++;
      }
    }

    return {
      unifiedDiff: patch,
      additions,
      deletions,
    };
  }

  /**
   * Generate a structured diff showing changes between old and new content
   * Useful for displaying to users in a readable format
   */
  static generateStructuredDiff(
    oldContent: string,
    newContent: string
  ): Array<{ type: "added" | "removed" | "unchanged"; content: string }> {
    const changes = Diff.diffLines(oldContent, newContent);
    const result: Array<{ type: "added" | "removed" | "unchanged"; content: string }> = [];

    for (const change of changes) {
      if (change.added) {
        result.push({ type: "added", content: change.value });
      } else if (change.removed) {
        result.push({ type: "removed", content: change.value });
      } else {
        result.push({ type: "unchanged", content: change.value });
      }
    }

    return result;
  }

  /**
   * Generate a human-readable summary of changes
   */
  static generateChangeSummary(
    oldContent: string,
    newContent: string
  ): string {
    const oldLines = oldContent.split("\n").length;
    const newLines = newContent.split("\n").length;
    const diff = newLines - oldLines;

    const changes = Diff.diffLines(oldContent, newContent);
    let additions = 0;
    let deletions = 0;

    for (const change of changes) {
      if (change.added) {
        additions += change.count || 0;
      } else if (change.removed) {
        deletions += change.count || 0;
      }
    }

    return `+${additions} -${deletions} (${oldLines} → ${newLines} lines)`;
  }

  /**
   * Check if two file contents are identical
   */
  static areContentsIdentical(content1: string, content2: string): boolean {
    return content1 === content2;
  }

  /**
   * Generate a minimal diff with only the changed sections
   * This is useful for showing users what will change before applying
   */
  static generateMinimalDiff(
    filePath: string,
    oldContent: string,
    newContent: string
  ): string {
    const changes = Diff.diffLines(oldContent, newContent);
    const lines: string[] = [];

    lines.push(`--- a/${filePath}`);
    lines.push(`+++ b/${filePath}`);

    let lineNumber = 1;

    for (const change of changes) {
      const changeLines = change.value.split("\n").filter((l) => l !== "");

      if (change.added) {
        for (const line of changeLines) {
          lines.push(`+ ${line}`);
        }
      } else if (change.removed) {
        for (const line of changeLines) {
          lines.push(`- ${line}`);
        }
      } else {
        // Only show first and last context line to keep it minimal
        if (changeLines.length > 0) {
          lines.push(`  ${changeLines[0]}`);
          if (changeLines.length > 2) {
            lines.push(`  ... (${changeLines.length - 2} unchanged lines)`);
          }
          if (changeLines.length > 1) {
            lines.push(`  ${changeLines[changeLines.length - 1]}`);
          }
        }
      }
    }

    return lines.join("\n");
  }

  /**
   * Preview changes in a user-friendly format
   * Shows what will be added/removed with clear visual indicators
   */
  static generatePreview(
    oldContent: string,
    newContent: string,
    maxLines: number = 20
  ): string {
    const changes = Diff.diffLines(oldContent, newContent);
    const lines: string[] = [];
    let totalLines = 0;

    for (const change of changes) {
      const changeLines = change.value.split("\n").filter((l, i, arr) => {
        // Keep empty lines except the last one if the change ends with \n
        return l !== "" || i < arr.length - 1;
      });

      for (const line of changeLines) {
        if (totalLines >= maxLines) {
          lines.push("... (preview truncated)");
          return lines.join("\n");
        }

        if (change.added) {
          lines.push(`✅ + ${line}`);
        } else if (change.removed) {
          lines.push(`❌ - ${line}`);
        } else {
          lines.push(`   ${line}`);
        }

        totalLines++;
      }
    }

    return lines.join("\n");
  }
}
