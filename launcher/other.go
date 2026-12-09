//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
)

func headless() bool                   { return true }
func fatal(msg string)                 { fmt.Fprintln(os.Stderr, msg) }
func openWindow(url string, wait bool) { fmt.Println("URL:", url) }
func openFolder(dir string)            { fmt.Println("open", dir) }
func openURL(u string)                 { fmt.Println("url", u) }
func hideWindow(cmd *exec.Cmd)         {}
