import type { Definition, Nodes, Root, RootContent, Table } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import * as React from "react";

export function parseMarkdown(source: string): Root {
  const root = fromMarkdown(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  // Resolve references before the caller splits the document into sections.
  const definitions = new Map<string, Definition>();
  function visit(nodes: RootContent[], resolve: boolean) {
    nodes.forEach((node, index) => {
      if (!resolve && node.type === "definition" && !definitions.has(node.identifier)) {
        definitions.set(node.identifier, node);
      }
      if (resolve && node.type === "linkReference") {
        const definition = definitions.get(node.identifier);
        if (definition) {
          nodes[index] = {
            type: "link",
            url: definition.url,
            title: definition.title,
            children: node.children,
            position: node.position,
          };
        }
      }
      if ("children" in node) visit(node.children, resolve);
    });
  }
  visit(root.children, false);
  if (definitions.size) visit(root.children, true);
  return root;
}

const isBreak = (value: string) => /^<br\s*\/?>$/i.test(value);

export function plain(node: Nodes): string {
  switch (node.type) {
    case "break": return "\n";
    case "html": return isBreak(node.value) ? "\n" : "";
    case "image":
    case "imageReference": return node.alt ?? "";
    case "footnoteReference": return "[" + (node.label ?? node.identifier) + "]";
    case "definition": return "";
    case "tableRow": return node.children.map(plain).join("\t");
    case "root":
    case "table":
    case "blockquote":
    case "footnoteDefinition":
    case "list":
    case "listItem": return node.children.map(plain).join("\n");
    default:
      if ("value" in node) return node.value;
      return "children" in node ? node.children.map(plain).join("") : "";
  }
}

function safeLink(url: string): boolean {
  if (!/^https?:\/\/[^\s\\]+$/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function numeric(value: string): boolean {
  return /^[↑↓≈<>≤≥]?(?:[+−-]?[¥￥$€£฿]?|[¥￥$€£฿][+−-])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[%％倍单次元万亿件人天笔×]|个百分点|泰铢|美元|THB|USD|CNY|pp)?$/i
    .test(value.replace(/\s/g, ""));
}

function renderTable(node: Table) {
  const [head, ...rows] = node.children;
  if (!head) return null;
  const values = rows.map(row => row.children.map(cell => plain(cell).trim()));
  return (
    <div className="dlr-table">
      <table>
        <thead>
          <tr>
            {head.children.map((cell, col) => {
              const column = values.map(row => row[col]).filter(Boolean);
              return (
                <th key={col} scope="col" data-number={(column.length > 0 && column.every(numeric)) || undefined}
                  style={{ textAlign: node.align?.[col] ?? undefined }}>
                  {renderNodes(cell.children)}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const total = /^(?:合计|总计|汇总|小计|(?:grand\s+|sub)?total)$/i.test(values[index][0] ?? "");
            return (
              <tr key={index} data-total={total || undefined}>
                {head.children.map((_, col) => (
                  <td key={col} data-number={numeric(values[index][col] ?? "") || undefined}
                    style={{ textAlign: node.align?.[col] ?? undefined }}>
                    {renderNodes(row.children[col]?.children ?? [])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function renderNodes(nodes: RootContent[]): React.ReactNode {
  return nodes.map((node, index) => <React.Fragment key={index}>{renderNode(node)}</React.Fragment>);
}

function renderNode(node: RootContent): React.ReactNode {
  switch (node.type) {
    case "heading": {
      const Heading = `h${node.depth}` as const;
      return <Heading>{renderNodes(node.children)}</Heading>;
    }
    case "text":
      return node.value.split(/\r\n?|\n/).map((line, i) => (
        <React.Fragment key={i}>{i > 0 && <br />}{line}</React.Fragment>
      ));
    case "break": return <br />;
    case "html": return isBreak(node.value) ? <br /> : null;
    case "paragraph": return <p>{renderNodes(node.children)}</p>;
    case "strong": return <strong>{renderNodes(node.children)}</strong>;
    case "emphasis": return <em>{renderNodes(node.children)}</em>;
    case "delete": return <del>{renderNodes(node.children)}</del>;
    case "inlineCode": return <code>{node.value}</code>;
    case "code": return <pre><code data-language={node.lang ?? undefined}>{node.value}</code></pre>;
    case "thematicBreak": return <hr />;
    case "blockquote": return <blockquote>{renderNodes(node.children)}</blockquote>;
    case "list":
      return node.ordered
        ? <ol start={node.start ?? undefined}>{renderNodes(node.children)}</ol>
        : <ul>{renderNodes(node.children)}</ul>;
    case "listItem":
      return (
        <li>
          {typeof node.checked === "boolean" && <input type="checkbox" checked={node.checked} disabled />}
          {node.children.map((child, i) => (
            <React.Fragment key={i}>
              {child.type === "paragraph" && !node.spread ? renderNodes(child.children) : renderNode(child)}
            </React.Fragment>
          ))}
        </li>
      );
    case "table": return renderTable(node);
    case "footnoteReference": return <sup>{plain(node)}</sup>;
    case "footnoteDefinition":
      return <aside role="doc-footnote"><sup>[{node.label ?? node.identifier}]</sup>{renderNodes(node.children)}</aside>;
    case "link":
      return safeLink(node.url)
        ? <a href={node.url} title={node.title ?? undefined} target="_blank" rel="noopener noreferrer">{renderNodes(node.children)}</a>
        : renderNodes(node.children);
    case "linkReference": return renderNodes(node.children);
    case "image":
    case "imageReference": return node.alt ?? "";
    default: return null;
  }
}

export function ReportBody({ nodes }: { nodes: RootContent[] }) {
  return <>{renderNodes(nodes)}</>;
}
