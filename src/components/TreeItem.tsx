import React, { useState } from 'react';
import { TreeNode } from '../adapters/types';
import { CS } from './theme';

interface TreeItemProps {
  label: string;
  nodeType?: TreeNode['type'];
  isFolder?: boolean;
  children?: React.ReactNode;
  onClick?: () => void;
  onIconClick?: (e: React.MouseEvent) => void;
  github1sUrl?: string | null;
  additions?: number;
  deletions?: number;
}

const TreeItem: React.FC<TreeItemProps> = ({
  label,
  nodeType,
  isFolder,
  children,
  onClick,
  onIconClick,
  github1sUrl,
  additions,
  deletions,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hover, setHover] = useState(false);

  const resolvedType: TreeNode['type'] = nodeType ?? (isFolder ? 'tree' : 'blob');
  const isTree = resolvedType === 'tree';
  const isBlob = resolvedType === 'blob';
  const isSubmodule = resolvedType === 'commit';

  const icon = isSubmodule ? '📦' : isTree ? (isOpen ? '📂' : '📁') : '📄';
  const color = isSubmodule ? CS.submodule : isTree ? CS.folder : CS.file;

  return (
    <div style={{ marginLeft: '10px', marginTop: '3px', userSelect: 'none' }}>
      <div
        className="octo-tree-row"
        title={isSubmodule ? `${label} (git submodule)` : undefined}
        style={{
          cursor: isSubmodule ? 'default' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          padding: '5px 8px',
          borderRadius: '9px',
          backgroundColor: hover && !isSubmodule ? CS.bgHover : 'transparent',
          border: `1px solid ${hover && !isSubmodule ? CS.rowBorder : 'transparent'}`,
          transition: 'background-color 0.15s, border-color 0.15s',
          fontFamily: CS.font,
          fontWeight: 600,
          fontSize: '13px',
          color,
          gap: '6px',
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={() => {
          if (isTree) setIsOpen(!isOpen);
          else if (isBlob && onClick) onClick();
        }}
      >
        {isTree && (
          <span
            style={{
              fontSize: '10px',
              opacity: 0.6,
              transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
              transition: 'transform 0.15s ease',
              flexShrink: 0,
              color: CS.folder,
            }}
          >
            ▶
          </span>
        )}

        <span style={{ fontSize: '15px', flexShrink: 0 }}>{icon}</span>

        <span
          style={{
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flex: 1,
            minWidth: 0,
          }}
        >
          {label}
        </span>

        {isBlob && (additions !== undefined || deletions !== undefined) && (
          <span
            style={{
              display: 'flex',
              gap: '5px',
              flexShrink: 0,
              fontSize: '11px',
              fontWeight: 700,
              fontFamily: CS.font,
            }}
          >
            {!!additions && <span style={{ color: '#4ade80' }}>+{additions}</span>}
            {!!deletions && <span style={{ color: '#ff6b6b' }}>-{deletions}</span>}
          </span>
        )}

        {(github1sUrl || isBlob) && (
          <span className="octo-row-actions">
            {github1sUrl && (
              <a
                href={github1sUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={e => e.stopPropagation()}
                title={`Open ${label} in GitHub1s`}
                aria-label={`Open ${label} in GitHub1s`}
                className="octo-action-pill"
              >
                1s
              </a>
            )}
            {isBlob && (
              <button
                type="button"
                title="Download"
                aria-label={`Download ${label}`}
                onClick={e => {
                  e.stopPropagation();
                  if (onIconClick) onIconClick(e);
                }}
                className="octo-action-pill"
                style={{ fontSize: '11px', padding: '1px 4px' }}
              >
                ⬇
              </button>
            )}
          </span>
        )}
      </div>

      {isTree && isOpen && (
        <div
          style={{
            marginTop: '2px',
            marginLeft: '14px',
            borderLeft: `1px solid ${CS.indent}`,
            paddingLeft: '4px',
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
};

export default TreeItem;
