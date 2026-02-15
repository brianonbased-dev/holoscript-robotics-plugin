/**
 * Integration tests for @holoscript/robotics-plugin
 *
 * Tests the full pipeline: HoloScript source → Lexer → Parser → AST → USD codegen
 * Also validates runtime interface contracts (ROS2, Gazebo, RobotJoint, RobotLink).
 */

import { Lexer, Token, TokenType } from '../src/lexer';
import { Parser } from '../src/parser';
import { CompositionNode, ObjectNode, PropertyValue } from '../src/ast';
import { USDCodeGen } from '../src/usd-codegen';
import {
  ROS2Config,
  GazeboConfig,
  RobotJoint,
  RobotLink,
  VERSION,
} from '../src/index';

// ============================================================================
// Lexer tests
// ============================================================================

describe('Lexer', () => {
  it('tokenizes a minimal composition', () => {
    const source = `composition "Robot" { }`;
    const tokens = new Lexer(source).tokenize();

    expect(tokens.length).toBeGreaterThanOrEqual(4);
    expect(tokens[0].type).toBe(TokenType.KEYWORD);
    expect(tokens[0].value).toBe('composition');
    expect(tokens[1].type).toBe(TokenType.STRING);
    expect(tokens[1].value).toBe('Robot');
    expect(tokens[2].type).toBe(TokenType.LBRACE);
    expect(tokens[3].type).toBe(TokenType.RBRACE);
  });

  it('tokenizes traits correctly', () => {
    const source = `object "Arm" @joint_revolute @force_sensor { }`;
    const tokens = new Lexer(source).tokenize();

    const traitTokens = tokens.filter((t) => t.type === TokenType.TRAIT);
    expect(traitTokens).toHaveLength(2);
    expect(traitTokens[0].value).toBe('joint_revolute');
    expect(traitTokens[1].value).toBe('force_sensor');
  });

  it('tokenizes numbers including negative', () => {
    const source = `position: [0.1, -2.0, 3.14]`;
    const tokens = new Lexer(source).tokenize();

    const numberTokens = tokens.filter((t) => t.type === TokenType.NUMBER);
    expect(numberTokens.length).toBeGreaterThanOrEqual(3);
  });

  it('tokenizes array properties', () => {
    const source = `axis: [0, 0, 1]`;
    const tokens = new Lexer(source).tokenize();

    expect(tokens.some((t) => t.type === TokenType.LBRACKET)).toBe(true);
    expect(tokens.some((t) => t.type === TokenType.RBRACKET)).toBe(true);
    expect(tokens.some((t) => t.type === TokenType.COLON)).toBe(true);
  });

  it('skips comments', () => {
    const source = `
      // This is a comment
      composition "Test" { }
    `;
    const tokens = new Lexer(source).tokenize();
    const commentTokens = tokens.filter((t) => t.type === TokenType.COMMENT);
    expect(commentTokens).toHaveLength(0); // Comments should be skipped
  });

  it('tracks line and column numbers', () => {
    const source = `composition "R" {\n  object "A" { }\n}`;
    const tokens = new Lexer(source).tokenize();

    // First token should be at line 1
    expect(tokens[0].line).toBe(1);
    // 'object' keyword should be on line 2
    const objectToken = tokens.find(
      (t) => t.type === TokenType.KEYWORD && t.value === 'object'
    );
    expect(objectToken?.line).toBe(2);
  });

  it('tokenizes string literals', () => {
    const source = `geometry: "cylinder"`;
    const tokens = new Lexer(source).tokenize();

    const strToken = tokens.find((t) => t.type === TokenType.STRING);
    expect(strToken).toBeDefined();
    expect(strToken!.value).toBe('cylinder');
  });

  it('handles empty input', () => {
    const tokens = new Lexer('').tokenize();
    expect(tokens).toHaveLength(1);
    expect(tokens[0].type).toBe(TokenType.EOF);
  });
});

// ============================================================================
// Parser tests
// ============================================================================

describe('Parser', () => {
  function parse(source: string): CompositionNode {
    const tokens = new Lexer(source).tokenize();
    return new Parser(tokens).parse();
  }

  it('parses minimal composition', () => {
    const ast = parse(`composition "MyRobot" { }`);
    expect(ast.type).toBe('composition');
    expect(ast.name).toBe('MyRobot');
    expect(ast.objects).toHaveLength(0);
  });

  it('parses object with traits', () => {
    const ast = parse(`
      composition "Robot" {
        object "Link1" @joint_revolute {
          geometry: "cylinder"
        }
      }
    `);
    expect(ast.objects).toHaveLength(1);
    expect(ast.objects[0].name).toBe('Link1');
    expect(ast.objects[0].traits).toContain('joint_revolute');
    expect(ast.objects[0].properties.geometry).toBe('cylinder');
  });

  it('parses multiple objects', () => {
    const ast = parse(`
      composition "TwoLink" {
        object "Base" {
          geometry: "cube"
        }
        object "Arm" @joint_revolute {
          geometry: "cylinder"
        }
      }
    `);
    expect(ast.objects).toHaveLength(2);
    expect(ast.objects[0].name).toBe('Base');
    expect(ast.objects[1].name).toBe('Arm');
  });

  it('parses array property values', () => {
    const ast = parse(`
      composition "R" {
        object "Link" {
          position: [1, 2, 3]
        }
      }
    `);
    const pos = ast.objects[0].properties.position;
    expect(Array.isArray(pos)).toBe(true);
    expect(pos).toEqual([1, 2, 3]);
  });

  it('parses numeric property values', () => {
    const ast = parse(`
      composition "R" {
        object "Link" {
          mass: 2.5
        }
      }
    `);
    expect(ast.objects[0].properties.mass).toBe(2.5);
  });

  it('parses string property values', () => {
    const ast = parse(`
      composition "R" {
        object "Link" {
          material: "metal"
        }
      }
    `);
    expect(ast.objects[0].properties.material).toBe('metal');
  });

  it('throws on unexpected end of input', () => {
    expect(() => parse(`composition "R" {`)).toThrow();
  });

  it('throws on missing composition keyword', () => {
    expect(() => parse(`object "X" { }`)).toThrow();
  });
});

// ============================================================================
// AST node types
// ============================================================================

describe('AST types', () => {
  it('CompositionNode has correct shape', () => {
    const node: CompositionNode = {
      type: 'composition',
      name: 'TestRobot',
      objects: [],
    };
    expect(node.type).toBe('composition');
    expect(node.name).toBe('TestRobot');
    expect(node.objects).toEqual([]);
  });

  it('ObjectNode has correct shape', () => {
    const node: ObjectNode = {
      type: 'object',
      name: 'Gripper',
      traits: ['joint_prismatic', 'force_sensor'],
      properties: {
        geometry: 'cube',
        mass: 0.5,
        position: [0, 0, 1],
      },
    };
    expect(node.traits).toHaveLength(2);
    expect(node.properties.mass).toBe(0.5);
  });

  it('PropertyValue accepts all valid types', () => {
    // string
    const s: PropertyValue = 'hello';
    // number
    const n: PropertyValue = 42;
    // boolean
    const b: PropertyValue = true;
    // number array
    const a: PropertyValue = [1, 2, 3];
    // nested PropertyValue array
    const nested: PropertyValue = [[1, 2], [3, 4]];

    expect(s).toBe('hello');
    expect(n).toBe(42);
    expect(b).toBe(true);
    expect(a).toEqual([1, 2, 3]);
    expect(nested).toEqual([[1, 2], [3, 4]]);
  });
});

// ============================================================================
// USD Code Generation
// ============================================================================

describe('USDCodeGen', () => {
  function generateUSD(source: string): string {
    const tokens = new Lexer(source).tokenize();
    const ast = new Parser(tokens).parse();
    return new USDCodeGen().generate(ast);
  }

  it('generates valid USD header', () => {
    const usd = generateUSD(`composition "Robot" { }`);

    expect(usd).toContain('#usda 1.0');
    expect(usd).toContain('upAxis = "Z"');
    expect(usd).toContain('metersPerUnit = 1.0');
    expect(usd).toContain(`defaultPrim = "Robot"`);
  });

  it('generates root Xform with PhysicsArticulationRootAPI', () => {
    const usd = generateUSD(`composition "Arm" { }`);

    expect(usd).toContain(`def Xform "Arm"`);
    expect(usd).toContain('PhysicsArticulationRootAPI');
  });

  it('generates link geometry', () => {
    const usd = generateUSD(`
      composition "SimpleBot" {
        object "Base" {
          geometry: "cube"
          dimensions: [0.2, 0.2, 0.1]
        }
      }
    `);

    expect(usd).toContain('Base');
    expect(usd).toContain('Cube');
  });

  it('generates joint objects for revolute traits', () => {
    const usd = generateUSD(`
      composition "ArmBot" {
        object "Link1" @joint_revolute {
          geometry: "cylinder"
          axis: [0, 0, 1]
          parent: "Base"
        }
        object "Base" {
          geometry: "cube"
        }
      }
    `);

    // Should generate USD content for both objects
    expect(usd).toContain('Base');
    expect(usd).toContain('Link1');
  });

  it('generates USD for full two-link arm', () => {
    const usd = generateUSD(`
      composition "TwoLinkArm" {
        object "Base" {
          geometry: "cube"
          dimensions: [0.2, 0.2, 0.1]
          material: "metal"
          mass: 5.0
        }
        object "Joint1" @joint_revolute {
          parent: "Base"
          axis: [0, 0, 1]
          lower_limit: -3.14
          upper_limit: 3.14
        }
        object "Link1" {
          geometry: "cylinder"
          length: 0.5
          radius: 0.05
          mass: 2.0
          parent: "Joint1"
        }
      }
    `);

    expect(usd).toContain('#usda 1.0');
    expect(usd).toContain('TwoLinkArm');
    expect(usd.length).toBeGreaterThan(100);
  });
});

// ============================================================================
// Full pipeline: source → USD
// ============================================================================

describe('Full pipeline', () => {
  it('end-to-end: lexer → parser → codegen', () => {
    const source = `
      composition "IntegrationTest" {
        object "Frame" {
          geometry: "cube"
          dimensions: [0.3, 0.3, 0.05]
          material: "aluminum"
          mass: 1.0
        }
      }
    `;

    // Step 1: Lex
    const tokens = new Lexer(source).tokenize();
    expect(tokens.length).toBeGreaterThan(5);

    // Step 2: Parse
    const ast = new Parser(tokens).parse();
    expect(ast.type).toBe('composition');
    expect(ast.name).toBe('IntegrationTest');
    expect(ast.objects).toHaveLength(1);

    // Step 3: Generate
    const usd = new USDCodeGen().generate(ast);
    expect(usd).toContain('#usda 1.0');
    expect(usd).toContain('IntegrationTest');
  });
});

// ============================================================================
// Runtime interface contracts
// ============================================================================

describe('Runtime interfaces', () => {
  it('ROS2Config accepts valid configuration', () => {
    const config: ROS2Config = {
      ros_bridge_url: 'ws://localhost:9090',
      namespace: '/my_robot',
      tf_prefix: 'robot_',
    };
    expect(config.ros_bridge_url).toBe('ws://localhost:9090');
    expect(config.namespace).toBe('/my_robot');
  });

  it('ROS2Config works with required fields only', () => {
    const config: ROS2Config = { ros_bridge_url: 'ws://192.168.1.100:9090' };
    expect(config.ros_bridge_url).toContain('192.168');
    expect(config.namespace).toBeUndefined();
  });

  it('GazeboConfig accepts full configuration', () => {
    const config: GazeboConfig = {
      world_file: '/worlds/robot_arena.world',
      model_sdf: '/models/robot.sdf',
      spawn_position: [1.0, 2.0, 0.0],
    };
    expect(config.spawn_position).toEqual([1.0, 2.0, 0.0]);
  });

  it('GazeboConfig works as empty config', () => {
    const config: GazeboConfig = {};
    expect(config.world_file).toBeUndefined();
  });

  it('RobotJoint defines all joint types', () => {
    const jointTypes: RobotJoint['type'][] = ['revolute', 'prismatic', 'fixed', 'continuous'];
    jointTypes.forEach((type) => {
      const joint: RobotJoint = {
        name: `test_${type}`,
        type,
        parent_link: 'parent',
        child_link: 'child',
      };
      expect(joint.type).toBe(type);
    });
  });

  it('RobotJoint with limits and axis', () => {
    const joint: RobotJoint = {
      name: 'shoulder_joint',
      type: 'revolute',
      parent_link: 'base_link',
      child_link: 'upper_arm',
      axis: [0, 0, 1],
      limits: { lower: -3.14, upper: 3.14, effort: 100, velocity: 2.0 },
    };
    expect(joint.axis).toEqual([0, 0, 1]);
    expect(joint.limits!.effort).toBe(100);
  });

  it('RobotLink with full specification', () => {
    const link: RobotLink = {
      name: 'base_link',
      inertial: {
        mass: 5.0,
        inertia: [0.1, 0.1, 0.05, 0, 0, 0],
      },
      visual: {
        geometry: 'mesh://meshes/base.stl',
        material: 'aluminum',
      },
      collision: {
        geometry: 'box(0.3, 0.3, 0.1)',
      },
    };
    expect(link.inertial!.mass).toBe(5.0);
    expect(link.inertial!.inertia).toHaveLength(6);
    expect(link.visual!.geometry).toContain('base.stl');
  });

  it('RobotLink works with minimal fields', () => {
    const link: RobotLink = { name: 'simple_link' };
    expect(link.name).toBe('simple_link');
    expect(link.inertial).toBeUndefined();
  });
});

// ============================================================================
// Version export
// ============================================================================

describe('Package exports', () => {
  it('exports VERSION', () => {
    expect(VERSION).toBe('1.0.0');
  });
});
