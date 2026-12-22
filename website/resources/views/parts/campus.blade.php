<x-slider :title="$title" name="gallery" :href="route('gallery')">
    @foreach ($photos as $photo)<x-photo :photo="$photo" :album="$photo->album"/>@endforeach
</x-slider>
