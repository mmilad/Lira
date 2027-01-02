#!/usr/bin/env node
// Single source of truth for Lira branch names. GitHub Actions and the
// optional local hook both call this file; do not copy the pattern elsewhere.
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const BRANCH_NAME_PATTERN=/^lira-[0-9]+\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const EXEMPT_BRANCH_NAMES=Object.freeze(['main','develop','ts-source']);

export function isAllowedBranchName(name: unknown){
  return typeof name==='string'&&((EXEMPT_BRANCH_NAMES as readonly string[]).includes(name)||BRANCH_NAME_PATTERN.test(name));
}

export function branchNameError(name: unknown){
  if(isAllowedBranchName(name))return null;
  const shown=typeof name==='string'&&name?JSON.stringify(name):'(empty)';
  return `Branch name ${shown} is not allowed. Use lira-<ticket>/<short-kebab-case-description>, for example lira-336/typecheck-coverage. Exempt: ${EXEMPT_BRANCH_NAMES.join(', ')}.`;
}

function currentBranchName(){
  const result=spawnSync('git',['rev-parse','--abbrev-ref','HEAD'],{encoding:'utf8'});
  if(result.status!==0)throw Error((result.stderr||'Could not read the current branch').trim());
  return result.stdout.trim();
}

export function checkBranchName(name=currentBranchName()){
  const error=branchNameError(name);
  if(error){console.error(error);return 1;}
  console.log(`Branch name ${JSON.stringify(name)} is allowed.`);
  return 0;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{process.exit(checkBranchName(process.argv[2]));}
  catch(error){console.error(error instanceof Error?error.message:error);process.exit(1);}
}
