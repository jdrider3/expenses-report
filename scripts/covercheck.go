//go:build ignore

// covercheck reads `go tool cover -func` output on stdin and exits non-zero when the total
// coverage is below the minimum percent (first argument, default 80). Mirrors the CI gate
// without needing awk, which is missing on Windows.
package main

import (
	"bufio"
	"fmt"
	"os"
	"strconv"
	"strings"
)

func main() {
	min := 80.0
	if len(os.Args) > 1 {
		v, err := strconv.ParseFloat(os.Args[1], 64)
		if err != nil {
			fmt.Fprintln(os.Stderr, "invalid minimum:", os.Args[1])
			os.Exit(2)
		}
		min = v
	}
	sc := bufio.NewScanner(os.Stdin)
	for sc.Scan() {
		line := sc.Text()
		fmt.Println(line)
		if !strings.HasPrefix(line, "total:") {
			continue
		}
		f := strings.Fields(line)
		total, err := strconv.ParseFloat(strings.TrimSuffix(f[len(f)-1], "%"), 64)
		if err != nil {
			fmt.Fprintln(os.Stderr, "cannot parse total:", line)
			os.Exit(2)
		}
		if total < min {
			fmt.Fprintf(os.Stderr, "Backend coverage %.1f%% is below %.0f%%\n", total, min)
			os.Exit(1)
		}
		fmt.Printf("Backend coverage %.1f%% (minimum %.0f%%)\n", total, min)
		return
	}
	fmt.Fprintln(os.Stderr, "no total line found")
	os.Exit(2)
}
