#!/usr/bin/env node
// Compatibility CLI. The declared package bin and the checkout pack guard still
// name this path. Authored source is tools/lira.mts. Pack emit stages that file
// to tools/lira.mjs, so the published tree does not contain this shim.
import "./lira.mts";
