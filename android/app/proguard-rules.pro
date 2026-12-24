# kotlinx.serialization: keep the generated serializers of the API models.
-keepattributes *Annotation*, InnerClasses
-keepclassmembers @kotlinx.serialization.Serializable class bd.edu.ittc.my.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class bd.edu.ittc.my.**$$serializer { *; }

# The code is public and a crash report should name its own lines, so names are kept. Unused code still goes.
-dontobfuscate
-keepattributes SourceFile,LineNumberTable
