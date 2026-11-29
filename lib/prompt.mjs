// prompt.mjs - ask a question in the terminal. `hidden` does not show what you type or paste,
// so a token never lands on screen. Works in Windows Terminal, PowerShell and macOS Terminal.
import readline from 'node:readline'

export function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    if (hidden) {
      // Print the question ourselves, then swallow the echo of every keystroke.
      process.stdout.write(question)
      rl._writeToOutput = () => {}
    }
    rl.question(hidden ? '' : question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(String(answer).trim())
    })
  })
}
