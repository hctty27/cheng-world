// Read the unscaled requestAnimationFrame clock through the game ticker.
// Rendering, countdowns and server connectivity never define lap time.
export class CircuitRaceClock
{
    constructor(readSeconds)
    {
        this.readSeconds = readSeconds
        this.reset()
    }

    get running() { return this.origin !== null }
    get elapsedTime() { return this.sample() / 1000 }

    reset()
    {
        this.origin = null
        this.last = 0
    }

    start()
    {
        this.reset()
        this.origin = this.readSeconds()
    }

    sample()
    {
        if(this.running)
            this.last = Math.max(this.last, Math.round((this.readSeconds() - this.origin) * 1000))
        return this.last
    }

    checkpoint()
    {
        return this.running ? this.sample() : null
    }

    finish()
    {
        // The finish line is also the last checkpoint. Record and freeze one
        // sample so the displayed result and uploaded final split agree.
        const milliseconds = this.checkpoint()
        this.origin = null
        return milliseconds
    }
}
