import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { findLocalApplicationImage } from '../src/models/AppDefinition'
import ImageMaker, { BuildLogsManager } from '../src/user/ImageMaker'
import CaptainConstants from '../src/utils/CaptainConstants'
import EnvVars from '../src/utils/EnvVars'

describe('Configurable application image prefix', () => {
    const originalEnv = process.env.CAPTAIN_APP_IMAGE_PREFIX
    const originalConfigPrefix = CaptainConstants.configs.appImagePrefix

    afterEach(() => {
        if (originalEnv === undefined) {
            delete process.env.CAPTAIN_APP_IMAGE_PREFIX
        } else {
            process.env.CAPTAIN_APP_IMAGE_PREFIX = originalEnv
        }
        CaptainConstants.configs.appImagePrefix = originalConfigPrefix
        jest.restoreAllMocks()
    })

    test('defaults to img-<namespace>- when unconfigured', () => {
        expect(EnvVars.keys.CAPTAIN_APP_IMAGE_PREFIX).toBe(
            'CAPTAIN_APP_IMAGE_PREFIX'
        )
        CaptainConstants.configs.appImagePrefix = ''
        expect(CaptainConstants.getAppImagePrefix('captain')).toBe(
            'img-captain-'
        )
        CaptainConstants.configs.appImagePrefix = '   '
        expect(CaptainConstants.getAppImagePrefix('captain')).toBe(
            'img-captain-'
        )
    })

    test('uses configured appImagePrefix and trims whitespace', () => {
        CaptainConstants.configs.appImagePrefix = '  img-opc-  '
        expect(CaptainConstants.getAppImagePrefix('captain')).toBe('img-opc-')
    })

    test('rejects invalid appImagePrefix values', () => {
        for (const invalidPrefix of ['IMG-OPC-', 'img/opc-', 'img opc-']) {
            CaptainConstants.configs.appImagePrefix = invalidPrefix
            expect(() =>
                CaptainConstants.getAppImagePrefix('captain')
            ).toThrow()
        }
    })

    test('reads CAPTAIN_APP_IMAGE_PREFIX from environment on module load', () => {
        jest.resetModules()
        process.env.CAPTAIN_APP_IMAGE_PREFIX = 'img-opc-'
        const freshConstants = require('../src/utils/CaptainConstants').default
        expect(freshConstants.getAppImagePrefix('captain')).toBe('img-opc-')
    })

    test('findLocalApplicationImage supports both configured and legacy img-captain- prefixes', () => {
        CaptainConstants.configs.appImagePrefix = 'img-opc-'
        const versions = [
            {
                version: 1,
                timeStamp: '2026-12-01T00:00:00.000Z',
                gitHash: undefined,
                preparedBuild: {
                    receipt: 'r1',
                    image: 'img-captain-demo:1',
                    log: '',
                },
            },
            {
                version: 2,
                timeStamp: '2026-12-10T00:00:00.000Z',
                gitHash: undefined,
                preparedBuild: {
                    receipt: 'r2',
                    image: 'img-opc-demo:2',
                    log: '',
                },
            },
            {
                version: 3,
                timeStamp: '2026-12-10T00:01:00.000Z',
                gitHash: undefined,
                preparedBuild: {
                    receipt: 'r3',
                    image: 'custom-demo:3',
                    log: '',
                },
            },
            {
                version: 4,
                timeStamp: '2026-12-10T00:02:00.000Z',
                gitHash: undefined,
                preparedBuild: {
                    receipt: 'r4',
                    image: 'registry.example.com/img-opc-demo:4',
                    log: '',
                },
            },
        ]

        expect(
            findLocalApplicationImage(versions, 'captain', 'img-captain-demo:1')
        ).toBe('img-captain-demo:1')
        expect(
            findLocalApplicationImage(versions, 'captain', 'img-opc-demo:2')
        ).toBe('img-opc-demo:2')
        expect(
            findLocalApplicationImage(versions, 'captain', 'custom-demo:3')
        ).toBeUndefined()
        expect(
            findLocalApplicationImage(
                versions,
                'captain',
                'registry.example.com/img-opc-demo:4'
            )
        ).toBeUndefined()
    })

    test('ImageMaker.ensureImage builds with configured appImagePrefix', async () => {
        CaptainConstants.configs.appImagePrefix = 'img-opc-'
        const dockerApi = {
            inspectLocalApplicationImage: jest
                .fn()
                .mockResolvedValue('sha256:abc123'),
        }
        const imageMaker = new ImageMaker(
            {
                getDefaultPushRegistryId: jest
                    .fn()
                    .mockResolvedValue(undefined),
            } as any,
            dockerApi as any,
            'captain',
            new BuildLogsManager()
        )
        const tempBaseDir = path.join(
            os.tmpdir(),
            'caprover-app-image-prefix-test'
        )
        jest.spyOn(
            imageMaker as any,
            'getDirectoryForRawSource'
        ).mockReturnValue(tempBaseDir)
        jest.spyOn(
            imageMaker as any,
            'extractContentIntoDestDirectory'
        ).mockImplementation(async (...args: unknown[]) => {
            fs.mkdirSync(args[1] as string, { recursive: true })
            return ''
        })
        jest.spyOn(
            imageMaker as any,
            'getAbsolutePathOfCaptainDefinition'
        ).mockResolvedValue(
            path.join(tempBaseDir, 'source_files', 'captain-definition')
        )
        jest.spyOn(imageMaker as any, 'getCaptainDefinition').mockResolvedValue(
            {
                schemaVersion: 2,
                dockerfileLines: ['FROM alpine:latest'],
            }
        )
        const buildSpy = jest
            .spyOn(imageMaker as any, 'getBuildPushAndReturnImageName')
            .mockResolvedValue('img-opc-demo:5')

        const result = await imageMaker.ensureImage(
            {
                captainDefinitionContentSource: {
                    captainDefinitionContent: '{}',
                    gitHash: '',
                },
            },
            'demo',
            './captain-definition',
            5,
            []
        )

        expect(buildSpy).toHaveBeenCalledWith(
            expect.anything(),
            expect.any(String),
            expect.any(String),
            expect.any(String),
            'img-opc-demo',
            'demo',
            5,
            [],
            undefined
        )
        expect(dockerApi.inspectLocalApplicationImage).toHaveBeenCalledWith(
            'img-opc-demo:5'
        )
        expect(result).toEqual({
            imageName: 'img-opc-demo:5',
            gitHash: '',
            localImageId: 'sha256:abc123',
        })
    })
})
