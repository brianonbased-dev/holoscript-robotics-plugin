/**
 * @holoscript/robotics-plugin v1.0.0
 * Complete robotics solution: Compile-time (USD/URDF) + Runtime (ROS2/Gazebo)
 *
 * Features:
 * - USD codegen for NVIDIA Isaac Sim (from holoscript-compiler)
 * - URDF/SDF export for ROS2/Gazebo
 * - ROS2 runtime integration (roslibjs)
 * - VR teleoperation and digital twins
 *
 * @packageDocumentation
 */

// Compile-time: USD/URDF codegen (from holoscript-compiler)
export { USDCodeGen } from './usd-codegen';
export { Lexer, Token, TokenType } from './lexer';
export { Parser } from './parser';
export * from './ast';

// Runtime: ROS2/Gazebo integration
export interface ROS2Config {
  ros_bridge_url: string;      // ws://localhost:9090
  namespace?: string;           // /my_robot
  tf_prefix?: string;           // robot_
}

export interface GazeboConfig {
  world_file?: string;          // path/to/world.world
  model_sdf?: string;           // path/to/model.sdf
  spawn_position?: [number, number, number];
}

export interface RobotJoint {
  name: string;
  type: 'revolute' | 'prismatic' | 'fixed' | 'continuous';
  parent_link: string;
  child_link: string;
  axis?: [number, number, number];
  limits?: { lower: number; upper: number; effort: number; velocity: number };
}

export interface RobotLink {
  name: string;
  inertial?: {
    mass: number;
    inertia: number[];  // [ixx, iyy, izz, ixy, ixz, iyz]
  };
  visual?: {
    geometry: string;
    material?: string;
  };
  collision?: {
    geometry: string;
  };
}

// Version
export const VERSION = '1.0.0';

// Re-export for convenience
export default {
  VERSION,
};
