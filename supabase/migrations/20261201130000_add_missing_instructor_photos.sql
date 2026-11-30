-- Instructor photos that did not come over in the first import.
-- Source: the old Allens Lane instructor directory (artcentercanvas).
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//8295_5855.jpg', updated_at = now() where source_instructor_id = '8295' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//8400_6863.img', updated_at = now() where source_instructor_id = '8400' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//12198_1781.jpg', updated_at = now() where source_instructor_id = '12198' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//12196_3354.img', updated_at = now() where source_instructor_id = '12196' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//10279_9892.jpg', updated_at = now() where source_instructor_id = '10279' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//10205_8493.jpg', updated_at = now() where source_instructor_id = '10205' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//8402_6747.jpg', updated_at = now() where source_instructor_id = '8402' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//11569_0222.img', updated_at = now() where source_instructor_id = '11569' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//12091_9911.jpg', updated_at = now() where source_instructor_id = '12091' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//12195_8564.jpg', updated_at = now() where source_instructor_id = '12195' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//8405_2790.jpg', updated_at = now() where source_instructor_id = '8405' and (image_url is null or image_url = '');
update public.instructors set image_url = 'https://alnimages.artcentercanvas.com/library/artist//8406_8207.jpg', updated_at = now() where source_instructor_id = '8406' and (image_url is null or image_url = '');
