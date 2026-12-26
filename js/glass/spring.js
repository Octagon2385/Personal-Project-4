// A damped spring. Everything that moves by itself runs on one of these.
export class Spring {
  constructor(value = 0, stiffness = 170, damping = 20) {
    this.value = value;
    this.target = value;
    this.speed = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  step(dt) {
    this.speed += ((this.target - this.value) * this.stiffness - this.speed * this.damping) * dt;
    this.value += this.speed * dt;
  }

  jump(value) {
    this.value = value;
    this.target = value;
    this.speed = 0;
  }

  // `fine` is the smallest difference anyone could see.
  resting(fine = 0.002) {
    return Math.abs(this.target - this.value) < fine && Math.abs(this.speed) < fine * 20;
  }
}
